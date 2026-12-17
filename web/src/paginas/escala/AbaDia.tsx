/**
 * Aba "Dia" da escala: o jeito simples de mexer na escala de um dia. Por setor, quem trabalha (com o horário de chegada)
 * e quem está de folga/férias/BH. No dia dá para mudar o horário, dar folga, chamar quem está de folga e trocar uma pessoa
 * por outra (quem sai fica de folga e quem entra assume o horário). Tudo vira ajuste do dia (escala_ajustar) e pode ser
 * desfeito ("voltar ao automático"). "Trabalha hoje" coloca quem está de folga para trabalhar no dia. PDF do dia para imprimir.
 */
import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { ArrowLeftRight, ChevronLeft, ChevronRight, Download, RotateCcw, UserMinus, UserPlus } from "lucide-react";
import type { EscalaDiaMembro, EscalaMembroMes, EscalaSetorMes, StatusAjusteEscala } from "@/tipos/banco";
import { Botao, Carregando, Cartao, Entrada, EntradaData, ErroCarga, Selecao, Selo } from "@/componentes/ui";
import { useAvisos } from "@/componentes/avisos";
import { useAjustarDia, useEscalaMes } from "@/consultas/escala";
import { useEmpresaAtual } from "@/lib/sessao";
import { diaSemanaCurto, formatarData, somarDias } from "@/lib/formato";
import { baixarElementoComoPdf } from "@/lib/pdf";

/** Ajustes aceitos pelo banco: de hoje − 62 a hoje + 366 dias. */
const DIAS_ANTES = 62;
const DIAS_DEPOIS = 366;

const ROTULO_AUSENCIA: Record<string, string> = {
  folga: "Folga",
  ferias: "Férias",
  banco_horas: "Folga BH",
  fora: "Fora da escala",
};

interface Pessoa {
  membro: EscalaMembroMes;
  dia: EscalaDiaMembro;
}

/** nome da área do caminho no mês (só quando o setor usa áreas) */
function nomeArea(s: EscalaSetorMes, area: number | null | undefined): string | null {
  if (area == null || (!(s.areas ?? []).some((n) => n.trim()) && !s.rodizio_areas_desde)) return null;
  return s.areas?.[area - 1]?.trim() || `Área ${area}`;
}

const ordenarPorChegada = (a: Pessoa, b: Pessoa) =>
  (a.dia.chegada ?? "99:99").localeCompare(b.dia.chegada ?? "99:99") || a.membro.nome.localeCompare(b.membro.nome, "pt-BR");

export function AbaDia({ hoje, editar }: { hoje: string; editar: boolean }) {
  const avisos = useAvisos();
  const { empresa } = useEmpresaAtual();
  const [data, setData] = useState(hoje);
  const anoMes = data.slice(0, 7);
  const mes = useEscalaMes(anoMes);
  const ajustar = useAjustarDia();
  const folha = useRef<HTMLDivElement>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  const podeMexer =
    editar && !!mes.data?.pode_editar && data >= somarDias(hoje, -DIAS_ANTES) && data <= somarDias(hoje, DIAS_DEPOIS);

  const setores = useMemo(
    () =>
      (mes.data?.setores ?? []).map((s) => {
        const pessoas: Pessoa[] = s.membros
          .map((m) => ({ membro: m, dia: m.dias.find((d) => d.data === data)! }))
          .filter((p) => p.dia && p.dia.status !== "fora");
        return {
          setor: s,
          trabalham: pessoas.filter((p) => p.dia.status === "trabalha").sort(ordenarPorChegada),
          fora: pessoas.filter((p) => p.dia.status !== "trabalha"),
        };
      }),
    [mes.data, data],
  );
  const totalTrabalham = setores.reduce((n, s) => n + s.trabalham.length, 0);
  const totalFora = setores.reduce((n, s) => n + s.fora.length, 0);

  async function gravar(funcionarioId: string, status: StatusAjusteEscala | null, chegada: string | null, motivo?: string) {
    await ajustar.mutateAsync({ anoMes, funcionarioId, data, status, chegada, motivo: motivo ?? null });
  }

  async function mudarHorario(p: Pessoa, hora: string) {
    if (!hora || hora === p.dia.chegada) return;
    try {
      // mantém o status do dia (automático continua automático); só a chegada muda
      await gravar(p.membro.funcionario_id, p.dia.origem === "ajuste" ? "trabalha" : null, hora);
      avisos.sucesso(`${p.membro.nome}: chegada às ${hora}`);
    } catch (e) {
      avisos.erro(e);
    }
  }

  async function darFolga(p: Pessoa) {
    try {
      await gravar(p.membro.funcionario_id, "folga", null, "Folga no dia");
      avisos.sucesso(`${p.membro.nome} de folga em ${formatarData(data)}`);
    } catch (e) {
      avisos.erro(e);
    }
  }

  async function chamar(p: Pessoa) {
    try {
      await gravar(p.membro.funcionario_id, "trabalha", p.membro.chegada_padrao ?? null, "Trabalha no dia de folga");
      avisos.sucesso(`${p.membro.nome} trabalha em ${formatarData(data)}`);
    } catch (e) {
      avisos.erro(e);
    }
  }

  /** quem sai fica de folga; quem entra assume o horário de quem saiu */
  async function trocar(sai: Pessoa, entra: Pessoa) {
    try {
      await gravar(entra.membro.funcionario_id, "trabalha", sai.dia.chegada ?? entra.membro.chegada_padrao ?? null, `Troca com ${sai.membro.nome}`);
      await gravar(sai.membro.funcionario_id, "folga", null, `Troca com ${entra.membro.nome}`);
      avisos.sucesso(`${entra.membro.nome} entra no lugar de ${sai.membro.nome}`);
    } catch (e) {
      avisos.erro(e);
    }
  }

  async function desfazer(p: Pessoa) {
    try {
      await gravar(p.membro.funcionario_id, null, null);
      avisos.sucesso(`${p.membro.nome}: dia voltou ao automático`);
    } catch (e) {
      avisos.erro(e);
    }
  }

  async function baixarPdf() {
    if (!folha.current) return;
    setGerandoPdf(true);
    try {
      await document.fonts?.ready;
      await baixarElementoComoPdf(folha.current, `escala-${data}.pdf`, `Escala ${formatarData(data)}`);
    } catch (e) {
      avisos.erro(e);
    } finally {
      setGerandoPdf(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Botao variante="secundario" tamanho="p" aria-label="Dia anterior" icone={<ChevronLeft aria-hidden className="size-4" />} onClick={() => setData((d) => somarDias(d, -1))} />
        <div className="w-44">
          <EntradaData id="escala-dia" valor={data} aoMudar={(v) => v && setData(v)} />
        </div>
        <Botao variante="secundario" tamanho="p" aria-label="Próximo dia" icone={<ChevronRight aria-hidden className="size-4" />} onClick={() => setData((d) => somarDias(d, 1))} />
        {data !== hoje && (
          <Botao variante="fantasma" tamanho="p" onClick={() => setData(hoje)}>
            Hoje
          </Botao>
        )}
        <span className="text-sm text-lavanda">
          {diaSemanaCurto(data)} · <b className="text-creme">{totalTrabalham}</b> trabalhando · <b className="text-creme">{totalFora}</b> de folga
        </span>
        <Botao className="ml-auto" icone={<Download aria-hidden className="size-4" />} carregando={gerandoPdf} disabled={!mes.data} onClick={() => void baixarPdf()}>
          PDF do dia
        </Botao>
      </div>

      {mes.isLoading ? (
        <Carregando texto="Carregando o dia…" />
      ) : mes.error ? (
        <ErroCarga erro={mes.error} aoTentar={() => void mes.refetch()} />
      ) : (
        <>
          {!podeMexer && editar && (
            <p className="text-sm text-lavanda">Este dia está fora do período em que a escala pode ser ajustada (até 62 dias para trás).</p>
          )}
          <div className="grid gap-5 xl:grid-cols-2">
            {setores.map(({ setor, trabalham, fora }) => (
              <Cartao key={setor.id} sobrancelha={`${trabalham.length} trabalhando · ${fora.length} de folga`} titulo={setor.nome}>
                {trabalham.length === 0 && <p className="text-sm text-lavanda">Ninguém trabalhando neste setor no dia.</p>}
                <ul className="flex flex-col divide-y divide-borda" aria-label={`Trabalham no ${setor.nome}`}>
                  {trabalham.map((p) => (
                    <LinhaTrabalha
                      key={`${p.dia.data}-${p.membro.funcionario_id}-${p.dia.chegada ?? ""}`}
                      p={p}
                      area={nomeArea(setor, p.membro.area)}
                      folgas={fora.filter((x) => x.dia.status === "folga")}
                      podeMexer={podeMexer}
                      ocupado={ajustar.isPending}
                      aoMudarHorario={(h) => void mudarHorario(p, h)}
                      aoDarFolga={() => void darFolga(p)}
                      aoTrocar={(entra) => void trocar(p, entra)}
                      aoDesfazer={() => void desfazer(p)}
                    />
                  ))}
                </ul>
                {fora.length > 0 && (
                  <div className="mt-4 border-t border-borda pt-3">
                    <p className="mb-2 text-xs font-bold tracking-[0.12em] text-lavanda uppercase">De folga</p>
                    <ul className="flex flex-col gap-2" aria-label={`De folga no ${setor.nome}`}>
                      {fora.map((p) => (
                        <li key={p.membro.funcionario_id} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2 text-sm text-creme">
                            <span className="truncate">{p.membro.nome}</span>
                            <Selo tom={p.dia.status === "ferias" ? "info" : p.dia.status === "banco_horas" ? "ouro" : "neutro"}>
                              {ROTULO_AUSENCIA[p.dia.status] ?? p.dia.status}
                            </Selo>
                            {p.dia.ajustado && <Selo tom="alerta">Ajustado</Selo>}
                          </span>
                          {podeMexer && (
                            <span className="flex gap-1">
                              {p.dia.ajustado && (
                                <Botao variante="fantasma" tamanho="p" icone={<RotateCcw aria-hidden className="size-4" />} disabled={ajustar.isPending} onClick={() => void desfazer(p)}>
                                  Desfazer
                                </Botao>
                              )}
                              {p.dia.status === "folga" && (
                                <Botao variante="secundario" tamanho="p" icone={<UserPlus aria-hidden className="size-4" />} disabled={ajustar.isPending} onClick={() => void chamar(p)}>
                                  {data === hoje ? "Trabalha hoje" : "Trabalha neste dia"}
                                </Botao>
                              )}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Cartao>
            ))}
          </div>
        </>
      )}

      {/* folha do PDF: fora da tela, com o visual do app */}
      <div aria-hidden className="pointer-events-none fixed top-0 -left-[100000px]">
        <div ref={folha} className="w-[760px] rounded-cartao border border-borda bg-cartao p-7 text-creme">
          <p className="text-xs font-bold tracking-[0.18em] text-ouro uppercase">Escala do dia{empresa ? ` · ${empresa.nome}` : ""}</p>
          <h2 className="font-display text-3xl text-creme">
            {formatarData(data)} <span className="text-lg text-lavanda">({diaSemanaCurto(data)})</span>
          </h2>
          <p className="mt-1 text-sm text-lavanda">
            {totalTrabalham} trabalhando · {totalFora} de folga
          </p>
          <div className="mt-5 grid grid-cols-2 gap-4">
            {setores.map(({ setor, trabalham, fora }) => (
              <div key={setor.id} className="rounded-entrada border border-borda p-3">
                <p className="mb-2 font-display text-lg text-creme">{setor.nome}</p>
                <table className="w-full text-sm">
                  <tbody>
                    {trabalham.map((p, i) => (
                      <tr key={p.membro.funcionario_id} className={clsx(i % 2 === 1 && "bg-linha-listrada")}>
                        <td className="py-1 pr-2">{p.membro.nome}</td>
                        <td className="py-1 pr-2 text-xs text-lavanda">{nomeArea(setor, p.membro.area) ?? ""}</td>
                        <td className="numero py-1 text-right font-semibold">{p.dia.chegada ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {trabalham.length === 0 && <p className="text-sm text-lavanda">Ninguém trabalhando.</p>}
                {fora.length > 0 && (
                  <p className="mt-2 text-xs text-lavanda">
                    <b>Folga:</b> {fora.map((p) => `${p.membro.nome}${p.dia.status !== "folga" ? ` (${ROTULO_AUSENCIA[p.dia.status] ?? p.dia.status})` : ""}`).join(", ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function LinhaTrabalha({
  p,
  area,
  folgas,
  podeMexer,
  ocupado,
  aoMudarHorario,
  aoDarFolga,
  aoTrocar,
  aoDesfazer,
}: {
  p: Pessoa;
  area: string | null;
  folgas: Pessoa[];
  podeMexer: boolean;
  ocupado: boolean;
  aoMudarHorario(h: string): void;
  aoDarFolga(): void;
  aoTrocar(entra: Pessoa): void;
  aoDesfazer(): void;
}) {
  const [hora, setHora] = useState(p.dia.chegada ?? "");
  const [trocando, setTrocando] = useState(false);
  const id = `dia-${p.membro.funcionario_id}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5" data-teste="trabalha">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 font-semibold text-creme">
          <span className="truncate">{p.membro.nome}</span>
          {area && <Selo tom="ouro">{area}</Selo>}
          {p.dia.ajustado && <Selo tom="alerta">Ajustado</Selo>}
        </p>
        {(p.membro.cargo || p.dia.motivo) && (
          <p className="text-xs text-lavanda">{[p.membro.cargo, p.dia.motivo].filter(Boolean).join(" · ")}</p>
        )}
      </div>
      {podeMexer ? (
        <>
          <label htmlFor={`${id}-h`} className="sr-only">
            Chegada de {p.membro.nome}
          </label>
          <Entrada
            id={`${id}-h`}
            type="time"
            className="numero h-9 w-[8.75rem]!"
            value={hora}
            disabled={ocupado}
            onChange={(e) => setHora(e.target.value)}
            onBlur={() => aoMudarHorario(hora)}
            onKeyDown={(e) => e.key === "Enter" && aoMudarHorario(hora)}
          />
          {trocando ? (
            <span className="flex items-center gap-1">
              <label htmlFor={`${id}-t`} className="sr-only">
                Quem entra no lugar de {p.membro.nome}
              </label>
              <Selecao
                id={`${id}-t`}
                className="h-9"
                defaultValue=""
                onChange={(e) => {
                  const entra = folgas.find((x) => x.membro.funcionario_id === e.target.value);
                  if (entra) aoTrocar(entra);
                  setTrocando(false);
                }}
              >
                <option value="">{folgas.length ? "Quem entra?" : "Ninguém de folga"}</option>
                {folgas.map((x) => (
                  <option key={x.membro.funcionario_id} value={x.membro.funcionario_id}>
                    {x.membro.nome}
                  </option>
                ))}
              </Selecao>
              <Botao variante="fantasma" tamanho="p" onClick={() => setTrocando(false)}>
                Cancelar
              </Botao>
            </span>
          ) : (
            <span className="flex gap-1">
              <Botao variante="secundario" tamanho="p" icone={<ArrowLeftRight aria-hidden className="size-4" />} disabled={ocupado} onClick={() => setTrocando(true)}>
                Trocar
              </Botao>
              <Botao variante="fantasma" tamanho="p" icone={<UserMinus aria-hidden className="size-4" />} disabled={ocupado} onClick={aoDarFolga}>
                Folga
              </Botao>
              {p.dia.ajustado && (
                <Botao variante="fantasma" tamanho="p" aria-label={`Desfazer ajuste de ${p.membro.nome}`} icone={<RotateCcw aria-hidden className="size-4" />} disabled={ocupado} onClick={aoDesfazer} />
              )}
            </span>
          )}
        </>
      ) : (
        <span className="numero font-semibold text-creme">{p.dia.chegada ?? "—"}</span>
      )}
    </li>
  );
}
