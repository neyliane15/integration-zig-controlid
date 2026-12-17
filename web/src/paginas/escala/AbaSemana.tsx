/**
 * Abas "Geral" (visão por setor) e "<setor>" (dia → quem trabalha/folga, grade da semana, caminho do rodízio).
 * Fonte: `escala_semana` (semana como está na escala: rodízio + ajustes da Escala do mês + coberturas; semana base = só o rodízio).
 */
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowRight, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { Botao, Cartao, FOCO, Pilulas } from "@/componentes/ui";
import { useAvisos } from "@/componentes/avisos";
import { useDefinirMembros } from "@/consultas/escala";
import type { EscalaSemana, EscalaSetorSemana } from "@/tipos/banco";
import { DIAS_SEMANA, horaParaChegada, indiceSegunda } from "@/lib/escala";
import { formatarDataCurta, somarDias } from "@/lib/formato";

export const CHIP =
  "inline-flex items-center rounded-lg px-2.5 py-1 text-[13px] font-semibold";
export const CHIP_TRABALHA = "bg-acento-suave text-ouro-claro";
export const CHIP_FOLGA = "bg-folga-suave text-perigo";

function Dica({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 text-xs leading-relaxed text-lavanda">{children}</p>
  );
}

function rotuloSemana(s: EscalaSemana): string {
  const fim = somarDias(s.semana_inicio, 6);
  return `${formatarDataCurta(s.semana_inicio)} a ${formatarDataCurta(fim)}`;
}

// ------------------------------------------------------------------ Geral
export function AbaGeral({
  semana,
  aoAbrirSetor,
}: {
  semana: EscalaSemana;
  aoAbrirSetor(id: string): void;
}) {
  const [visao, setVisao] = useState<"semana" | "base">("semana");
  const total = semana.setores.reduce((a, s) => a + s.total, 0);
  const contagem = (s: EscalaSetorSemana) =>
    visao === "semana" ? s.na_escala_semana : s.na_escala_base;
  const todos =
    visao === "semana" ? semana.na_escala_semana : semana.na_escala_base;
  return (
    <Cartao
      sobrancelha={`Visão geral · ${total} na escala`}
      titulo="Quantos trabalham em cada dia"
      acoes={
        <Pilulas<"semana" | "base">
          rotulo="Semana mostrada"
          opcoes={[
            { id: "semana", rotulo: `Esta semana (${rotuloSemana(semana)})` },
            { id: "base", rotulo: "Semana base" },
          ]}
          valor={visao}
          aoMudar={setVisao}
        />
      }
    >
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-[520px] border-separate border-spacing-y-1 text-sm">
          <thead>
            <tr className="text-xs font-semibold text-lavanda">
              <th className="px-2 py-1 text-left font-semibold">Setor</th>
              <th className="px-1 py-1 font-semibold">Total</th>
              {DIAS_SEMANA.map((d) => (
                <th key={d} className="px-1 py-1 font-semibold">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {semana.setores.map((s) => (
              <tr key={s.id} className="bg-noite">
                <td className="rounded-l-[10px] p-0">
                  <button
                    type="button"
                    onClick={() => aoAbrirSetor(s.id)}
                    className={clsx(
                      "w-full px-2.5 py-2 text-left font-semibold text-creme hover:text-ouro-claro",
                      FOCO,
                    )}
                  >
                    {s.nome}
                  </button>
                </td>
                <td className="text-center">
                  <span
                    className={clsx(
                      CHIP,
                      CHIP_TRABALHA,
                      "numero min-w-9 justify-center px-1 text-xs",
                    )}
                  >
                    {s.total}
                  </span>
                </td>
                {contagem(s).map((n, i) => (
                  <td
                    key={i}
                    className={clsx(
                      "numero py-2 text-center text-creme",
                      i === 6 && "rounded-r-[10px]",
                    )}
                  >
                    {n}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="font-bold text-ouro-claro">
              <td className="border-t border-borda px-2.5 pt-2.5">Todos</td>
              <td className="numero border-t border-borda pt-2.5 text-center">
                {total}
              </td>
              {todos.map((n, i) => (
                <td
                  key={i}
                  className="numero border-t border-borda pt-2.5 text-center"
                >
                  {n}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <Dica>
        Os números por dia indicam quem está na escala (sem contar férias e
        ajustes do dia). Toque em um setor para ver os detalhes; use a aba
        Escala do mês para ajustar dias e copiar para o Excel.
      </Dica>
    </Cartao>
  );
}

// ------------------------------------------------------------------ Setor
export function AbaSetor({
  semana,
  setorId,
  hoje,
  editar = false,
}: {
  semana: EscalaSemana;
  setorId: string;
  hoje: string;
  editar?: boolean;
}) {
  const setor = semana.setores.find((s) => s.id === setorId);
  const hojeIdx = indiceSegunda(new Date(`${hoje}T12:00:00Z`).getUTCDay());
  const [dia, setDia] = useState(hojeIdx);
  const [destaque, setDestaque] = useState<string | null>(null);
  const [visao, setVisao] = useState<"semana" | "base">("semana");
  if (!setor) return null;
  const folgas = (m: EscalaSetorSemana["membros"][number]) =>
    visao === "semana" ? m.folgas_semana : m.folgas_base;
  const trabalham = setor.membros.filter((m) => !m.folgas_semana.includes(dia));
  // quem só cobre e não trabalha no dia não está "de folga": está fora da escala
  const folgam = setor.membros.filter((m) => !m.cobertura && m.folgas_semana.includes(dia));
  const dataDia = somarDias(semana.semana_inicio, dia);

  return (
    <div className="grid min-w-0 gap-5">
      <Cartao
        sobrancelha="Escolha um dia"
        titulo={`${setor.nome} · ${DIAS_SEMANA[dia]} ${formatarDataCurta(dataDia)}`}
      >
        <div
          role="radiogroup"
          aria-label="Dia da semana"
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        >
          {DIAS_SEMANA.map((d, i) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={i === dia}
              onClick={() => setDia(i)}
              className={clsx(
                "min-h-9 shrink-0 rounded-pilula border px-3.5 text-sm font-semibold transition-colors",
                FOCO,
                i === dia
                  ? "border-ouro bg-ouro text-tinta-ouro"
                  : "border-borda bg-cartao text-creme hover:border-borda-forte",
              )}
            >
              {d}
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-[0.06em] text-lavanda uppercase">
              Trabalham ({trabalham.length})
            </h3>
            <div className="flex flex-wrap gap-1.5" data-teste="trabalham">
              {trabalham.length
                ? trabalham.map((m) => (
                    <span
                      key={m.funcionario_id}
                      className={clsx(CHIP, CHIP_TRABALHA)}
                    >
                      {m.nome}
                      {m.chegada_padrao
                        ? ` · ${horaParaChegada(m.chegada_padrao)}`
                        : ""}
                    </span>
                  ))
                : "—"}
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-[0.06em] text-lavanda uppercase">
              Folgam ({folgam.length})
            </h3>
            <div className="flex flex-wrap gap-1.5" data-teste="folgam">
              {folgam.length ? (
                folgam.map((m) => (
                  <span
                    key={m.funcionario_id}
                    className={clsx(CHIP, CHIP_FOLGA)}
                  >
                    {m.nome}
                  </span>
                ))
              ) : (
                <span className="text-sm text-lavanda">Ninguém</span>
              )}
            </div>
          </div>
        </div>
        <Dica>
          Semana de {rotuloSemana(semana)} como está na escala: o rodízio com as
          mudanças feitas na Escala do mês (folgas, férias, BH e coberturas).
        </Dica>
      </Cartao>

      <Cartao
        sobrancelha="Grade semanal"
        titulo={
          visao === "semana"
            ? `Semana de ${rotuloSemana(semana)}`
            : "Semana base"
        }
        acoes={
          <Pilulas<"semana" | "base">
            rotulo="Semana da grade"
            opcoes={[
              { id: "semana", rotulo: "Esta semana" },
              { id: "base", rotulo: "Semana base" },
            ]}
            valor={visao}
            aoMudar={setVisao}
          />
        }
      >
        <div className="-mx-1 overflow-x-auto px-1">
          <table className="w-full min-w-[480px] border-separate border-spacing-y-1 text-sm">
            <thead>
              <tr>
                <th />
                {DIAS_SEMANA.map((d, i) => (
                  <th key={d} className="p-0">
                    <button
                      type="button"
                      onClick={() => setDia(i)}
                      className={clsx(
                        "w-full px-1 py-1 text-xs font-semibold",
                        FOCO,
                        i === dia
                          ? "text-ouro-claro underline underline-offset-4"
                          : "text-lavanda hover:text-creme",
                      )}
                    >
                      {d}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {setor.membros.filter((m) => visao === "semana" || !m.cobertura).map((m) => {
                const hl = destaque === m.funcionario_id;
                return (
                  <tr
                    key={m.funcionario_id}
                    className={hl ? "bg-acento-suave" : "bg-noite"}
                  >
                    <td className="rounded-l-[10px] p-0">
                      <button
                        type="button"
                        aria-pressed={hl}
                        onClick={() =>
                          setDestaque(hl ? null : m.funcionario_id)
                        }
                        className={clsx(
                          "w-full truncate px-2.5 py-2 text-left font-semibold text-creme",
                          FOCO,
                        )}
                      >
                        {m.nome}
                      </button>
                    </td>
                    {DIAS_SEMANA.map((d, j) => {
                      const f = folgas(m).includes(j);
                      return (
                        <td
                          key={d}
                          className={clsx(
                            "px-1 py-2 text-center",
                            j === 6 && "rounded-r-[10px]",
                          )}
                        >
                          <span
                            className={clsx(
                              "inline-block w-full max-w-11 rounded-lg py-1 text-[11px] font-semibold",
                              f ? CHIP_FOLGA : CHIP_TRABALHA,
                            )}
                          >
                            {f ? "Folga" : "●"}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              <tr className="font-bold text-ouro-claro">
                <td className="border-t border-borda px-2.5 pt-2.5">
                  Na escala
                </td>
                {(visao === "semana"
                  ? setor.na_escala_semana
                  : setor.na_escala_base
                ).map((n, i) => (
                  <td
                    key={i}
                    className="numero border-t border-borda pt-2.5 text-center"
                  >
                    {n}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <Dica>
          Toque no nome para destacar a pessoa e em um dia para ver a equipe
          daquele dia.
        </Dica>
      </Cartao>

      <CaminhoASeguir setor={setor} editar={editar} />
    </div>
  );
}

/**
 * "Caminho a seguir" editável: a ordem de cada caminho do rodízio (quem assume a folga de quem na semana seguinte),
 * mover a pessoa de caminho ou para folga fixa. Grava a equipe do setor (escala_definir_membros) e reapura.
 */
type Caminhos = { caminho: number | null; funcionarios: string[] }[];

function caminhosDe(setor: EscalaSetorSemana): Caminhos {
  return [
    ...setor.caminhos.map((c) => ({ caminho: c.caminho as number | null, funcionarios: [...c.funcionarios] })),
    { caminho: null, funcionarios: setor.membros.filter((m) => m.caminho == null && !m.cobertura).map((m) => m.funcionario_id) },
  ];
}

function CaminhoASeguir({ setor, editar }: { setor: EscalaSetorSemana; editar: boolean }) {
  const avisos = useAvisos();
  const definir = useDefinirMembros();
  const original = useMemo(() => caminhosDe(setor), [setor]);
  const [rascunho, setRascunho] = useState<Caminhos>(original);
  useEffect(() => setRascunho(original), [original]);
  const nome = (id: string) => setor.membros.find((m) => m.funcionario_id === id)?.nome ?? "?";
  const sujo = JSON.stringify(rascunho) !== JSON.stringify(original);
  const rotas = rascunho.filter((c) => c.caminho != null);
  const fixas = rascunho.find((c) => c.caminho == null)?.funcionarios ?? [];
  const proximoCaminho = Math.max(0, ...rotas.map((c) => c.caminho ?? 0)) + 1;

  function mover(id: string, delta: -1 | 1) {
    setRascunho((cs) =>
      cs.map((c) => {
        const i = c.funcionarios.indexOf(id);
        if (i < 0 || c.caminho == null) return c;
        const j = i + delta;
        if (j < 0 || j >= c.funcionarios.length) return c;
        const f = [...c.funcionarios];
        [f[i], f[j]] = [f[j]!, f[i]!];
        return { ...c, funcionarios: f };
      }),
    );
  }

  function mudarCaminho(id: string, destino: string) {
    const alvo = destino === "fixa" ? null : Number(destino);
    setRascunho((cs) => {
      const sem = cs.map((c) => ({ ...c, funcionarios: c.funcionarios.filter((x) => x !== id) }));
      const existe = sem.some((c) => c.caminho === alvo);
      const com = existe
        ? sem.map((c) => (c.caminho === alvo ? { ...c, funcionarios: [...c.funcionarios, id] } : c))
        : [...sem.slice(0, -1), { caminho: alvo, funcionarios: [id] }, sem[sem.length - 1]!];
      // caminho que ficou vazio some (a folga fixa fica sempre)
      return com.filter((c) => c.caminho == null || c.funcionarios.length > 0);
    });
  }

  async function salvar() {
    const onde = new Map<string, { caminho: number | null; posicao: number | null }>();
    // renumera os caminhos 1..N na ordem em que aparecem
    let n = 0;
    for (const c of rascunho) {
      if (c.caminho == null) c.funcionarios.forEach((id) => onde.set(id, { caminho: null, posicao: null }));
      else {
        n += 1;
        c.funcionarios.forEach((id, i) => onde.set(id, { caminho: n, posicao: i + 1 }));
      }
    }
    try {
      await definir.mutateAsync({
        setorId: setor.id,
        // quem só cobre fica fora da lista (continua no setor como cobertura)
        membros: setor.membros.filter((m) => !m.cobertura).map((m) => ({
          funcionario_id: m.funcionario_id,
          folgas_base: m.folgas_base,
          chegada_padrao: m.chegada_padrao,
          caminho: onde.get(m.funcionario_id)?.caminho ?? null,
          posicao: onde.get(m.funcionario_id)?.posicao ?? null,
        })),
      });
      avisos.sucesso(`${setor.nome}: caminhos salvos.`);
    } catch (e) {
      avisos.erro(e);
    }
  }

  const seletor = (id: string, atual: number | null) =>
    editar && (
      <select
        aria-label={`Mover ${nome(id)} para`}
        className={clsx("h-7 rounded-entrada border border-borda bg-entrada px-1 text-[11px] text-creme", FOCO)}
        value={atual == null ? "fixa" : String(atual)}
        onChange={(e) => mudarCaminho(id, e.target.value)}
      >
        {rotas.map((c) => (
          <option key={c.caminho} value={String(c.caminho)}>
            Caminho {c.caminho}
          </option>
        ))}
        <option value={String(proximoCaminho)}>Novo caminho</option>
        <option value="fixa">Folga fixa</option>
      </select>
    );

  return (
    <Cartao sobrancelha="Rodízio" titulo="Caminho a seguir">
      {rotas.length === 0 && <p className="text-sm text-lavanda">Nenhum caminho de rodízio neste setor.</p>}
      <div className="flex flex-col gap-3" data-teste="caminhos">
        {rotas.map((c) => (
          <div key={c.caminho} className="flex flex-wrap items-center gap-1.5" aria-label={`Caminho ${c.caminho}`}>
            <span className="mr-1 text-xs font-semibold text-lavanda">{c.caminho}.</span>
            {c.funcionarios.map((id, i) => (
              <span key={id} className="inline-flex items-center gap-1.5">
                {i > 0 && <ArrowRight aria-hidden className="size-3.5 text-lavanda" />}
                <span className={clsx(CHIP, CHIP_TRABALHA, "inline-flex items-center gap-1")}>
                  {editar && (
                    <button type="button" aria-label={`${nome(id)} uma posição antes`} disabled={i === 0} className={clsx("rounded disabled:opacity-30", FOCO)} onClick={() => mover(id, -1)}>
                      <ChevronLeft aria-hidden className="size-3.5" />
                    </button>
                  )}
                  {nome(id)}
                  {editar && (
                    <button type="button" aria-label={`${nome(id)} uma posição depois`} disabled={i === c.funcionarios.length - 1} className={clsx("rounded disabled:opacity-30", FOCO)} onClick={() => mover(id, 1)}>
                      <ChevronRight aria-hidden className="size-3.5" />
                    </button>
                  )}
                </span>
                {seletor(id, c.caminho)}
              </span>
            ))}
            <RotateCcw aria-label="volta ao início" className="ml-1 size-3.5 text-lavanda" />
          </div>
        ))}
      </div>
      {fixas.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-sm text-lavanda">
          Folga fixa:
          {fixas.map((id) => (
            <span key={id} className="inline-flex items-center gap-1">
              <span className="text-creme">{nome(id)}</span>
              {seletor(id, null)}
            </span>
          ))}
        </div>
      )}
      {editar && sujo && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 rounded-entrada border border-ouro/40 bg-cartao p-2">
          <span className="mr-auto text-sm text-lavanda">Caminhos alterados. A escala do mês é recalculada ao salvar.</span>
          <Botao variante="fantasma" onClick={() => setRascunho(original)}>
            Descartar
          </Botao>
          <Botao carregando={definir.isPending} onClick={() => void salvar()}>
            Salvar caminhos
          </Botao>
        </div>
      )}
      <Dica>
        A cada semana, cada pessoa assume a folga da próxima posição do caminho. Ao chegar ao fim, volta ao início.
        {editar && " Use as setas para mudar a ordem e a lista para trocar a pessoa de caminho."}
      </Dica>
    </Cartao>
  );
}
