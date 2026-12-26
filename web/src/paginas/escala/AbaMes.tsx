/**
 * Aba "Escala do mês": grade editável (réplica do modelo do cliente). Clicar na célula e digitar o horário de chegada
 * (8 → 8h, 11:30 → 11h30), `f` folga, `fe` férias, vazio limpa; Enter/↓ desce, ↑ sobe, ←/→ andam. Painel com
 * Folga / Trabalha / Férias / Automático, chegada do dia, troca de folga e faltas (v5: FJ justificada com motivo e anexo opcional,
 * FI injustificada — tiram a comissão do dia). Copiar para Excel (TSV).
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import clsx from "clsx";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  FileDown,
  FileUp,
  GripVertical,
  Plus,
  Repeat,
  UserX,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Botao,
  Cartao,
  Carregando,
  ErroCarga,
  FOCO,
  Selecao,
  Entrada,
  Vazio,
  Modal,
  Campo,
} from "@/componentes/ui";
import { useAvisos } from "@/componentes/avisos";
import type {
  EscalaDiaMembro,
  EscalaMembroMes,
  EscalaMes,
  EscalaSetorMes,
  StatusAjusteEscala,
} from "@/tipos/banco";
import {
  useAjustarDia,
  useEscalaMes,
  useSubstituir,
  useSalvarMembro,
  useAdicionarFuncionarioEscala,
  useTrocarFolga,
  useMoverLinha,
} from "@/consultas/escala";
import {
  useFaltas,
  useRegistrarFalta,
  useRemoverFalta,
} from "@/consultas/faltas";
import { comprimirImagem } from "@/lib/imagem";
import { baixarElementoComoPdf } from "@/lib/pdf";
import { useEmpresaAtual } from "@/lib/sessao";
import {
  DIAS_SEMANA,
  chegadaParaHora,
  codigoFalta,
  faltaDoTexto,
  horaParaChegada,
  interpretarCelula,
  montarTsv,
  nomeDoMes,
  normT,
  proximaCelula,
  somarMeses,
  statusAutomatico,
  teclaNavega,
  textoCelula,
} from "@/lib/escala";
import { formatarData, normalizar, somarDias } from "@/lib/formato";
import { useFuncionarios, useSalvarFuncionario } from "@/consultas/funcionarios";
import { invalidar } from "@/lib/consultas";

interface Selecionada {
  funcionarioId: string;
  data: string;
}

/** Chegada gravada só para o dia (diferente da padrão). */
function chegadaDoAjuste(
  m: EscalaMembroMes,
  d: EscalaDiaMembro,
): string | null {
  return d.ajustado && d.chegada && d.chegada !== m.chegada_padrao
    ? d.chegada
    : null;
}

/** Texto da célula na grade: F, FÉ ou a chegada do dia quando difere da padrão (a padrão aparece ao lado do nome). */
/** Seleção de várias células (como no Excel): de (r0, c0) até (r1, c1). */
interface Faixa {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}
const dentroDaFaixa = (f: Faixa, r: number, c: number) =>
  r >= Math.min(f.r0, f.r1) && r <= Math.max(f.r0, f.r1) && c >= Math.min(f.c0, f.c1) && c <= Math.max(f.c0, f.c1);

/** O que a grade oferece às células: seleção (clique com Shift, arrastar, Shift+setas), colar e apagar em bloco. */
interface Grade {
  faixa: Faixa | null;
  iniciar(r: number, c: number, estender: boolean): void;
  arrastar(r: number, c: number): void;
  estender(r: number, c: number): void;
  /** true = colou em várias células (o colar normal da célula não acontece) */
  colar(r: number, c: number, texto: string): boolean;
  /** true = apagou a seleção inteira */
  limpar(): boolean;
}
const GradeCtx = createContext<Grade | null>(null);

/** Código da escala (F, FÉ, BH, FJ, FI, horário ou vazio)? Qualquer outra coisa é nome de funcionário. */
function ehCodigo(texto: string): boolean {
  const v = normT(texto);
  return v === "" || ["F", "FÉ", "BH", "FJ", "FI"].includes(v) || /^\d{1,2}h(\d{2})?$/.test(v);
}

/** Nome curto para caber na célula (primeiro nome, até 6 letras). */
function nomeCurto(nome: string): string {
  return (nome.trim().split(/\s+/)[0] ?? "").slice(0, 6);
}

function textoDaGrade(m: EscalaMembroMes, d: EscalaDiaMembro): string {
  if (d.status === "fora") return "";
  if (d.falta) return codigoFalta(d.falta);
  if (d.substituto) return nomeCurto(d.substituto);
  return textoCelula(
    d.status,
    d.status === "trabalha" ? chegadaDoAjuste(m, d) : null,
  );
}

function automatico(
  mes: EscalaMes,
  setor: EscalaSetorMes,
  funcionarioId: string,
  j: number,
): "folga" | "trabalha" {
  const dia = mes.dias[j];
  if (!dia || dia.semana == null) return "trabalha";
  return statusAutomatico(
    funcionarioId,
    dia.semana,
    dia.dia_semana,
    setor,
    mes.fase ?? 0,
  );
}

export function AbaMes({
  mes,
  aoMudarMes,
}: {
  mes: string;
  aoMudarMes(m: string): void;
}) {
  const consulta = useEscalaMes(mes);
  const ajustar = useAjustarDia();
  const substituir = useSubstituir();
  const funcionarios = useFuncionarios();
  const salvarFuncionario = useSalvarFuncionario();
  const salvarMembro = useSalvarMembro();
  const adicionarNovo = useAdicionarFuncionarioEscala();
  const qc = useQueryClient();
  const [faixa, setFaixa] = useState<Faixa | null>(null);
  const arrastando = useRef(false);
  useEffect(() => {
    const soltar = () => (arrastando.current = false);
    window.addEventListener("mouseup", soltar);
    return () => window.removeEventListener("mouseup", soltar);
  }, []);
  const avisos = useAvisos();
  const [sel, setSel] = useState<Selecionada | null>(null);
  /** pessoa cuja linha está sendo movida (janela Mover linha) */
  const [mover, setMover] = useState<EscalaMembroMes | null>(null);
  /** célula em que digitaram FJ: o painel abre o formulário de motivo */
  const [pedirJustificativa, setPedirJustificativa] = useState<string | null>(
    null,
  );
  const registrarFalta = useRegistrarFalta();
  const removerFalta = useRemoverFalta();
  const [msg, setMsg] = useState<string | null>(null);
  const [tsvManual, setTsvManual] = useState<string | null>(null);
  const areaTsv = useRef<HTMLTextAreaElement>(null);
  const tabela = useRef<HTMLDivElement>(null);
  const legenda = useRef<HTMLDivElement>(null);
  const { empresa } = useEmpresaAtual();
  const [gerandoPdf, setGerandoPdf] = useState(false);

  /** PDF com o visual do app: cabeçalho + a grade inteira do mês (sem rolagem) + legenda, numa cópia fora da tela. */
  async function baixarPdf() {
    const grade = tabela.current?.querySelector("table");
    if (!m || !grade) return;
    setGerandoPdf(true);
    const titulo = nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase());
    const caixa = document.createElement("div");
    caixa.className = "rounded-cartao border border-borda bg-cartao text-creme";
    Object.assign(caixa.style, {
      position: "fixed",
      top: "0",
      left: "-100000px",
      padding: "28px",
      width: `${grade.scrollWidth + 58}px`,
    });
    const cab = document.createElement("div");
    cab.style.marginBottom = "16px";
    cab.innerHTML =
      '<p class="text-xs font-bold tracking-[0.18em] text-ouro uppercase"></p><h2 class="font-display text-3xl text-creme"></h2>';
    (cab.firstChild as HTMLElement).textContent = `Escala do mês${empresa ? ` · ${empresa.nome}` : ""}`;
    (cab.lastChild as HTMLElement).textContent = titulo;
    caixa.appendChild(cab);
    const copia = grade.cloneNode(true) as HTMLElement;
    copia.querySelectorAll("[data-mover]").forEach((e) => e.remove());
    const moldura = document.createElement("div");
    moldura.className = "rounded-entrada border border-borda";
    moldura.appendChild(copia);
    caixa.appendChild(moldura);
    if (legenda.current) caixa.appendChild(legenda.current.cloneNode(true));
    document.body.appendChild(caixa);
    try {
      await document.fonts?.ready;
      await baixarElementoComoPdf(caixa, `escala-${mes}.pdf`, `Escala ${titulo}`);
    } catch (e) {
      avisos.erro(e);
    } finally {
      caixa.remove();
      setGerandoPdf(false);
    }
  }

  useEffect(() => {
    setSel(null);
    setMsg(null);
    setTsvManual(null);
  }, [mes]);
  useEffect(() => {
    if (tsvManual != null) areaTsv.current?.select();
  }, [tsvManual]);

  const m = consulta.data;
  const linhas = useMemo(
    () =>
      m
        ? m.setores.flatMap((s) =>
            s.membros.map((x) => ({ setor: s, membro: x })),
          )
        : [],
    [m],
  );
  const editar = !!m?.pode_editar;

  function gravar(
    funcionarioId: string,
    data: string,
    status: StatusAjusteEscala | null,
    chegada: string | null,
  ) {
    ajustar.mutate(
      { anoMes: mes, funcionarioId, data, status, chegada },
      { onError: (e) => avisos.erro(e) },
    );
  }

  /** Grava o texto digitado; false = recusado aqui (a célula volta ao valor anterior). */
  function confirmarTexto(
    setor: EscalaSetorMes,
    membro: EscalaMembroMes,
    j: number,
    texto: string,
  ): boolean {
    if (!m) return true;
    const d = membro.dias[j];
    if (!d || d.status === "fora") return true;
    if (normT(texto) === normT(textoDaGrade(membro, d))) return true;
    if (!ehCodigo(texto)) {
      const achado = acharFuncionario(texto);
      if (typeof achado === "string") {
        avisos.erro(achado);
        return false;
      }
      cobrir(membro, [d.data], achado.id);
      return true;
    }
    if (d.substituto_id) {
      // célula coberta: primeiro desfaz a cobertura; vazio = volta ao automático
      substituir.mutate(
        { funcionarioId: membro.funcionario_id, datas: [d.data], substitutoId: null },
        {
          onSuccess: () => {
            if (normT(texto) !== "") confirmarTexto(setor, membro, j, texto);
          },
          onError: (e) => avisos.erro(e),
        },
      );
      return true;
    }
    const falta = faltaDoTexto(texto);
    if (falta === "justificada") {
      // motivo obrigatório: abre o formulário no painel
      setSel({ funcionarioId: membro.funcionario_id, data: d.data });
      setPedirJustificativa(`${membro.funcionario_id}|${d.data}`);
      return false;
    }
    if (falta === "injustificada") {
      registrarFalta.mutate(
        {
          funcionarioId: membro.funcionario_id,
          data: d.data,
          tipo: "injustificada",
          motivo: null,
        },
        {
          onSuccess: () =>
            avisos.sucesso(`Falta injustificada de ${membro.nome} registrada`),
          onError: (e) => avisos.erro(e),
        },
      );
      return true;
    }
    if (d.falta) {
      if (normT(texto) === "") {
        removerFalta.mutate(
          { funcionarioId: membro.funcionario_id, data: d.data },
          {
            onSuccess: () => avisos.sucesso("Falta removida"),
            onError: (e) => avisos.erro(e),
          },
        );
        return true;
      }
      avisos.erro(
        `Dia com falta em ${formatarData(d.data)}: remova a falta antes`,
      );
      return false;
    }
    const auto = automatico(m, setor, membro.funcionario_id, j);
    const r = interpretarCelula(
      texto,
      { folga: auto === "folga", ferias: false },
      membro.chegada_padrao,
    );
    gravar(membro.funcionario_id, d.data, r.estado, r.chegada);
    return true;
  }

  /** funcionário ativo pelo nome digitado (começo do nome ou de uma palavra); texto = erro para mostrar */
  function acharFuncionario(texto: string): { id: string; nome: string } | string {
    const q = normalizar(texto);
    const ativos = (funcionarios.data ?? []).filter((f) => f.ativo);
    const exatos = ativos.filter((f) => normalizar(f.nome) === q);
    if (exatos.length === 1) return exatos[0]!;
    const achados = ativos.filter((f) => {
      const n = normalizar(f.nome);
      return n.startsWith(q) || n.split(/\s+/).some((p) => p.startsWith(q));
    });
    if (achados.length === 1) return achados[0]!;
    if (!achados.length) return `Não achei funcionário com "${texto.trim()}". Use F, FÉ, BH, um horário (ex.: 18h) ou o nome de alguém.`;
    return `Mais de um funcionário com "${texto.trim()}" (${achados.slice(0, 4).map((f) => f.nome).join(", ")}…): digite mais do nome.`;
  }

  function cobrir(membro: EscalaMembroMes, datas: string[], substitutoId: string | null) {
    const dias = datas.filter((dt) => membro.dias.find((x) => x.data === dt && x.status !== "fora"));
    if (!dias.length) return;
    substituir.mutate(
      { funcionarioId: membro.funcionario_id, datas: dias, substitutoId },
      {
        onSuccess: (n) => {
          if (substitutoId && !n) avisos.info(`${membro.nome} não trabalha nesse(s) dia(s): nada para cobrir.`);
        },
        onError: (e) => avisos.erro(e),
      },
    );
  }

  /** células da seleção (linha, coluna), em ordem */
  function celulasDaFaixa(f: Faixa) {
    const out: { r: number; c: number }[] = [];
    for (let r = Math.min(f.r0, f.r1); r <= Math.max(f.r0, f.r1); r++)
      for (let c = Math.min(f.c0, f.c1); c <= Math.max(f.c0, f.c1); c++) out.push({ r, c });
    return out;
  }

  /** o mesmo texto em várias células (Excel: digitar com várias selecionadas + Enter) */
  function aplicarEmCelulas(celulas: { r: number; c: number; texto: string }[]) {
    if (!m) return;
    // nomes: uma cobertura por pessoa com todos os dias de uma vez
    const porMembro = new Map<string, { membro: EscalaMembroMes; datas: string[]; alvo: string | null }>();
    for (const { r, c, texto } of celulas) {
      const l = linhas[r];
      const d = l?.membro.dias[c];
      if (!l || !d || d.status === "fora") continue;
      if (!ehCodigo(texto)) {
        const achado = acharFuncionario(texto);
        if (typeof achado === "string") {
          avisos.erro(achado);
          return;
        }
        const k = `${l.membro.funcionario_id}|${achado.id}`;
        const g = porMembro.get(k) ?? { membro: l.membro, datas: [], alvo: achado.id };
        g.datas.push(d.data);
        porMembro.set(k, g);
      } else if (normT(texto) === "" && d.substituto_id) {
        const k = `${l.membro.funcionario_id}|-`;
        const g = porMembro.get(k) ?? { membro: l.membro, datas: [], alvo: null };
        g.datas.push(d.data);
        porMembro.set(k, g);
      } else {
        confirmarTexto(l.setor, l.membro, c, texto);
      }
    }
    for (const g of porMembro.values()) cobrir(g.membro, g.datas, g.alvo);
  }

  /** confirma a célula; com várias selecionadas (incluindo esta), vale para todas */
  function confirmarCelula(setor: EscalaSetorMes, membro: EscalaMembroMes, r: number, j: number, texto: string): boolean {
    if (faixa && celulasDaFaixa(faixa).length > 1 && dentroDaFaixa(faixa, r, j)) {
      const d = membro.dias[j];
      if (d && normT(texto) !== normT(textoDaGrade(membro, d))) {
        aplicarEmCelulas(celulasDaFaixa(faixa).map((x) => ({ ...x, texto })));
        setFaixa(null);
        return true;
      }
    }
    return confirmarTexto(setor, membro, j, texto);
  }

  /** renomear direto na grade: muda o cadastro (vale para ponto, comissão, Zig… em todo o sistema) */
  function renomear(membro: EscalaMembroMes, nome: string) {
    const novo = nome.trim();
    if (!novo || novo === membro.nome) return;
    salvarFuncionario.mutate(
      { id: membro.funcionario_id, dados: { nome: novo } },
      {
        onSuccess: () => {
          void invalidar(qc, "escala-mes", "escala-semana");
          avisos.sucesso(`${membro.nome} agora é ${novo}`);
        },
        onError: (e) => avisos.erro(e),
      },
    );
  }

  /** nova linha no setor: funcionário já cadastrado (fora da escala) ou um nome novo (cria o cadastro) */
  function adicionarLinha(setor: EscalaSetorMes, texto: string) {
    const nome = texto.trim();
    if (!nome || !m) return;
    const naEscala = new Map(m.setores.flatMap((st) => st.membros.map((x) => [x.funcionario_id, st.nome] as const)));
    const q = normalizar(nome);
    const existente = (funcionarios.data ?? []).find((f) => f.ativo && normalizar(f.nome) === q);
    const dados = { folgasBase: [] as number[], chegadaPadrao: null, caminho: null, posicao: null };
    const pronto = { onSuccess: () => avisos.sucesso(`${nome} entrou no ${setor.nome}. Marque as folgas (F) na grade.`), onError: (e: unknown) => avisos.erro(e) };
    if (existente) {
      const onde = naEscala.get(existente.id);
      if (onde) return avisos.erro(`${existente.nome} já está na escala (${onde}).`);
      salvarMembro.mutate({ setorId: setor.id, funcionarioId: existente.id, dados }, pronto);
    } else {
      adicionarNovo.mutate({ setorId: setor.id, nome, cargo: null, dados }, pronto);
    }
  }

  const grade: Grade = {
    faixa,
    iniciar: (r, c, estender) => {
      arrastando.current = true;
      setFaixa((f) => (estender && f ? { ...f, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c }));
    },
    arrastar: (r, c) => {
      if (arrastando.current) setFaixa((f) => (f ? { ...f, r1: r, c1: c } : f));
    },
    estender: (r, c) => setFaixa((f) => (f ? { ...f, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c })),
    colar: (r, c, texto) => {
      const linhasTsv = texto.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
      const celulas = linhasTsv.flatMap((linha, i) => linha.split("\t").map((t, j) => ({ r: r + i, c: c + j, texto: t })));
      if (celulas.length <= 1) return false;
      aplicarEmCelulas(celulas.filter((x) => x.r < linhas.length && x.c < (m?.dias.length ?? 0)));
      setFaixa(null);
      return true;
    },
    limpar: () => {
      if (!faixa || celulasDaFaixa(faixa).length <= 1) return false;
      aplicarEmCelulas(celulasDaFaixa(faixa).map((x) => ({ ...x, texto: "" })));
      setFaixa(null);
      return true;
    },
  };

  async function copiar() {
    if (!m) return;
    setTsvManual(null);
    const tsv = montarTsv(
      m.dias.map((d) => ({
        dia: Number(d.data.slice(8)),
        data: d.data,
        semana: d.dia_semana,
        rotulo: DIAS_SEMANA[d.dia_semana]!,
      })),
      m.setores.map((s) => ({
        nome: s.nome,
        linhas: s.membros.map((x) => ({
          nome: x.nome,
          celulas: x.dias.map((d) =>
            d.status === "fora"
              ? ""
              : textoCelula(d.status, d.chegada, d.falta ?? null),
          ),
          chegadaPadrao: "",
          folgas: x.folgas,
          ferias: x.ferias,
          bancoHoras: x.banco_horas,
        })),
      })),
      m.na_escala,
    );
    try {
      await navigator.clipboard.writeText(tsv);
      setMsg("Escala copiada. Cole em uma planilha do Excel ou Google Sheets.");
    } catch {
      setTsvManual(tsv);
      setMsg(
        "Não consegui copiar automaticamente. Copie o texto abaixo (Ctrl+C) e cole na planilha.",
      );
    }
  }

  const selecionado = useMemo(() => {
    if (!sel || !m) return null;
    for (const s of m.setores) {
      const membro = s.membros.find(
        (x) => x.funcionario_id === sel.funcionarioId,
      );
      if (membro) {
        const j = m.dias.findIndex((d) => d.data === sel.data);
        const dia = membro.dias[j];
        if (dia) return { setor: s, membro, dia, j };
      }
    }
    return null;
  }, [sel, m]);

  return (
    <Cartao
      sobrancelha="Escala do mês"
      titulo={nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase())}
      acoes={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Botao
              variante="secundario"
              tamanho="p"
              aria-label="Mês anterior"
              onClick={() => aoMudarMes(somarMeses(mes, -1))}
            >
              <ChevronLeft aria-hidden className="size-4" />
            </Botao>
            <label className="sr-only" htmlFor="escala-mes">
              Mês
            </label>
            <Entrada
              id="escala-mes"
              type="month"
              value={mes}
              onChange={(e) =>
                /^\d{4}-\d{2}$/.test(e.target.value) &&
                aoMudarMes(e.target.value)
              }
              className="h-9! w-[170px]! text-sm!"
            />
            <Botao
              variante="secundario"
              tamanho="p"
              aria-label="Próximo mês"
              onClick={() => aoMudarMes(somarMeses(mes, 1))}
            >
              <ChevronRight aria-hidden className="size-4" />
            </Botao>
          </div>
          <Botao
            tamanho="p"
            icone={<ClipboardCopy aria-hidden />}
            disabled={!m}
            onClick={() => void copiar()}
          >
            Copiar para Excel
          </Botao>
          <Botao
            tamanho="p"
            variante="secundario"
            icone={<FileDown aria-hidden />}
            disabled={!m || linhas.length === 0}
            carregando={gerandoPdf}
            onClick={() => void baixarPdf()}
          >
            Baixar PDF
          </Botao>
        </div>
      }
    >
      {msg && (
        <p role="status" className="mt-2 text-xs font-semibold text-ouro-claro">
          {msg}
        </p>
      )}
      {tsvManual != null && (
        <textarea
          ref={areaTsv}
          readOnly
          aria-label="Escala em texto para copiar"
          value={tsvManual}
          className="mt-2 h-28 w-full rounded-entrada border border-borda bg-entrada p-2 font-mono text-xs text-creme"
        />
      )}

      {consulta.isLoading ? (
        <Carregando texto="Montando o mês…" />
      ) : consulta.error ? (
        <div className="mt-4">
          <ErroCarga
            erro={consulta.error}
            aoTentar={() => void consulta.refetch()}
          />
        </div>
      ) : !m || linhas.length === 0 ? (
        <div className="mt-4">
          <Vazio
            titulo="Ninguém na escala"
            descricao="Adicione pessoas aos setores na aba Equipe."
          />
        </div>
      ) : (
        <>
          <div
            ref={tabela}
            className="mt-3 max-w-full overflow-x-auto rounded-entrada border border-borda"
            data-teste="grade-mes"
            data-hoje={m.hoje}
          >
            <GradeCtx.Provider value={grade}>
            <table className="w-max border-separate border-spacing-0 text-[11px]">
              <thead>
                <tr>
                  <th className="sticky left-0 z-20 min-w-[118px] border-b border-borda bg-cartao px-2 py-1.5 text-left text-xs font-semibold text-lavanda">
                    Nome
                  </th>
                  {m.dias.map((d) => (
                    <th
                      key={d.data}
                      scope="col"
                      className={clsx(
                        "min-w-[34px] border-b border-borda px-0 py-1.5 text-center font-semibold text-lavanda",
                        d.dia_semana === 0 && "border-l-2 border-l-borda-forte",
                        d.data === m.hoje && "text-ouro-claro",
                      )}
                    >
                      <span className="numero text-creme">
                        {Number(d.data.slice(8))}
                      </span>
                      <br />
                      <small className="text-[9px] font-medium">
                        {DIAS_SEMANA[d.dia_semana]}
                      </small>
                    </th>
                  ))}
                  <th className="min-w-[52px] border-b border-borda px-1 text-center text-xs font-bold text-ouro-claro">
                    Folgas
                  </th>
                </tr>
              </thead>
              <tbody>
                {m.setores.map((s) => {
                  const inicio = linhas.findIndex((l) => l.setor.id === s.id);
                  return [
                    // faixa do setor com as datas de novo (facilita a leitura sem subir até o topo)
                    <tr key={`s-${s.id}`} data-teste="datas-setor">
                      <th
                        scope="rowgroup"
                        className="sticky left-0 z-10 border-b border-borda bg-acento-suave px-2 py-1 text-left text-xs font-bold text-ouro-claro"
                      >
                        {s.nome}
                      </th>
                      {m.dias.map((d) => (
                        <td
                          key={d.data}
                          aria-hidden="true"
                          className={clsx(
                            "border-b border-borda bg-acento-suave px-0 py-0.5 text-center leading-tight text-lavanda",
                            d.dia_semana === 0 && "border-l-2 border-l-borda-forte",
                            d.data === m.hoje && "text-ouro-claro",
                          )}
                        >
                          <span className="numero text-[10px] font-semibold text-creme">{Number(d.data.slice(8))}</span>
                          <br />
                          <small className="text-[8px] font-medium">{DIAS_SEMANA[d.dia_semana]}</small>
                        </td>
                      ))}
                      <td className="border-b border-borda bg-acento-suave" />
                    </tr>,
                    ...s.membros.map((x, k) => (
                      <LinhaMembro
                        key={x.funcionario_id}
                        membro={x}
                        area={nomeArea(s, x.area)}
                        listrada={k % 2 === 1}
                        r={inicio + k}
                        totalLinhas={linhas.length}
                        totalColunas={m.dias.length}
                        editar={editar}
                        limite={{
                          min: somarDias(m.hoje, -62),
                          max: somarDias(m.hoje, 366),
                        }}
                        selecionada={
                          sel?.funcionarioId === x.funcionario_id
                            ? sel.data
                            : null
                        }
                        aoSelecionar={(data) =>
                          setSel({ funcionarioId: x.funcionario_id, data })
                        }
                        aoConfirmar={(j, t) => confirmarCelula(s, x, inicio + k, j, t)}
                        aoRenomear={(nome) => renomear(x, nome)}
                        aoMover={() => setMover(x)}
                        tabela={tabela}
                      />
                    )),
                    ...(editar
                      ? [
                          <LinhaNova
                            key={`novo-${s.id}`}
                            setor={s}
                            colunas={m.dias.length}
                            sugestoes={(funcionarios.data ?? [])
                              .filter((f) => f.ativo && !m.setores.some((st) => st.membros.some((x) => x.funcionario_id === f.id)))
                              .map((f) => f.nome)}
                            ocupado={salvarMembro.isPending || adicionarNovo.isPending}
                            aoAdicionar={(t) => adicionarLinha(s, t)}
                          />,
                        ]
                      : []),
                  ];
                })}
                <tr className="font-bold text-ouro-claro">
                  <td className="sticky left-0 z-10 border-t-2 border-borda bg-cartao px-2 py-1.5 text-xs">
                    Na escala
                  </td>
                  {m.na_escala.map((n, j) => (
                    <td
                      key={j}
                      className={clsx(
                        "numero border-t-2 border-borda bg-cartao py-1.5 text-center",
                        m.dias[j]?.dia_semana === 0 &&
                          "border-l-2 border-l-borda-forte",
                      )}
                    >
                      {n}
                    </td>
                  ))}
                  <td className="border-t-2 border-borda bg-cartao" />
                </tr>
              </tbody>
            </table>
            </GradeCtx.Provider>
          </div>
          <ResumoAlertas mes={m} />
          <div ref={legenda}>
            <Legenda />
          </div>
          {editar && (
            <PainelDia
              mes={m}
              sel={selecionado}
              ocupado={ajustar.isPending}
              aoGravar={gravar}
              pedirJustificativa={pedirJustificativa}
              aoConsumirPedido={() => setPedirJustificativa(null)}
            />
          )}
        </>
      )}
      {mover && m && <MoverLinha m={m} membro={mover} aoFechar={() => setMover(null)} />}
    </Cartao>
  );
}

// ------------------------------------------------------------------ linha / célula

/** Janela "Mover linha": escolhe o setor e antes de quem a linha entra (ou no fim). */
function MoverLinha({ m, membro, aoFechar }: { m: EscalaMes; membro: EscalaMembroMes; aoFechar(): void }) {
  const mover = useMoverLinha();
  const avisos = useAvisos();
  const origem = m.setores.find((s) => s.membros.some((x) => x.funcionario_id === membro.funcionario_id));
  const [setorId, setSetorId] = useState(origem?.id ?? m.setores[0]?.id ?? "");
  const destino = m.setores.find((s) => s.id === setorId);
  const outros = (destino?.membros ?? []).filter((x) => x.funcionario_id !== membro.funcionario_id);
  // padrão: a posição em que ela já está (a linha seguinte), ou o fim em outro setor
  const proxima = (() => {
    if (!origem || origem.id !== setorId) return "";
    const i = origem.membros.findIndex((x) => x.funcionario_id === membro.funcionario_id);
    return origem.membros[i + 1]?.funcionario_id ?? "";
  })();
  const [antes, setAntes] = useState(proxima);
  useEffect(() => setAntes(proxima), [setorId]); // eslint-disable-line react-hooks/exhaustive-deps
  const trocaSetor = origem != null && origem.id !== setorId;
  const semMudanca = !trocaSetor && antes === proxima;

  function confirmar() {
    if (!destino) return;
    mover.mutate(
      { funcionarioId: membro.funcionario_id, setorId: destino.id, antesDe: antes || null },
      {
        onSuccess: () => {
          avisos.sucesso(trocaSetor ? `${membro.nome} foi para o ${destino.nome}.` : `Linha de ${membro.nome} movida.`);
          aoFechar();
        },
        onError: (e) => avisos.erro(e),
      },
    );
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={`Mover a linha de ${membro.nome}`}
      largura="p"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao onClick={confirmar} carregando={mover.isPending} disabled={semMudanca || !destino}>
            Mover
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo rotulo="Setor" htmlFor="mover-setor">
          <Selecao id="mover-setor" value={setorId} onChange={(e) => setSetorId(e.target.value)}>
            {m.setores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
                {s.id === origem?.id ? " (atual)" : ""}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Posição" htmlFor="mover-antes">
          <Selecao id="mover-antes" value={antes} onChange={(e) => setAntes(e.target.value)}>
            {outros.map((x) => (
              <option key={x.funcionario_id} value={x.funcionario_id}>
                Antes de {x.nome}
              </option>
            ))}
            <option value="">No fim do {destino?.nome ?? "setor"}</option>
          </Selecao>
        </Campo>
        {trocaSetor && (
          <p className="rounded-entrada border border-alerta/40 bg-alerta/10 px-3 py-2 text-sm text-creme">
            Ao trocar de setor, as folgas de {membro.nome} passam a seguir o rodízio do {destino?.nome}, e o rodízio do{" "}
            {origem?.nome} se ajusta sem ela. Os dias marcados à mão continuam. Confira a grade depois.
          </p>
        )}
      </div>
    </Modal>
  );
}

/** nome da área do caminho no mês (só quando o setor usa áreas: nomes definidos ou rodízio ligado) */
function nomeArea(s: EscalaSetorMes, area: number | null | undefined): string | null {
  if (area == null || (!(s.areas ?? []).some((n) => n.trim()) && !s.rodizio_areas_desde)) return null;
  return s.areas?.[area - 1]?.trim() || `Área ${area}`;
}

function LinhaMembro({
  membro,
  area,
  listrada,
  r,
  totalLinhas,
  totalColunas,
  editar,
  limite,
  selecionada,
  aoSelecionar,
  aoConfirmar,
  aoRenomear,
  aoMover,
  tabela,
}: {
  membro: EscalaMembroMes;
  aoRenomear(nome: string): void;
  aoMover(): void;
  /** área do mês (rodízio de área) */
  area?: string | null;
  /** linhas alternadas em dois tons (como "formatar como tabela" do Excel) */
  listrada: boolean;
  limite: { min: string; max: string };
  r: number;
  totalLinhas: number;
  totalColunas: number;
  editar: boolean;
  selecionada: string | null;
  aoSelecionar(data: string): void;
  aoConfirmar(j: number, texto: string): boolean;
  tabela: React.RefObject<HTMLDivElement | null>;
}) {
  const alertas = membro.alertas ?? [];
  // 5x2: vermelho = 7+ dias seguidos sem folga ou menos folgas no mês do que o 5x2 dá; sem bolinha = não conferido
  const nivel = membro.escala_5x2 === true ? "verde" : membro.escala_5x2 === false ? "vermelho" : null;
  const [nome, setNome] = useState(membro.nome);
  useEffect(() => setNome(membro.nome), [membro.nome]);
  return (
    <tr className={listrada ? "bg-linha-listrada" : "bg-cartao"} data-listrada={listrada ? "1" : undefined}>
      <td
        className={clsx(
          "sticky left-0 z-10 max-w-[150px] min-w-[118px] truncate border-b sm:max-w-[220px] sm:min-w-[150px] border-borda px-2 py-1 text-xs font-semibold text-creme",
          listrada ? "bg-linha-listrada" : "bg-cartao",
        )}
        title={[area ? `${membro.nome} · ${area}` : membro.nome, ...(nivel === "verde" ? ["5x2 ok"] : alertas.map((a) => a.texto))].join("\n")}
        data-alerta={nivel ?? undefined}
      >
        {nivel && (
          <span
            role="img"
            aria-label={nivel === "verde" ? "5x2 ok" : `Fora do 5x2: ${alertas.map((a) => a.texto).join("; ")}`}
            className={clsx("mr-1.5 inline-block size-2 rounded-full align-middle", nivel === "vermelho" ? "bg-perigo" : "bg-sucesso")}
          />
        )}
        {editar && (
          <button
            type="button"
            onClick={aoMover}
            data-mover=""
            aria-label={`Mover a linha de ${membro.nome}`}
            title="Mover a linha (outra posição ou outro setor)"
            className={clsx("-ml-1 mr-0.5 inline-grid size-5 place-items-center rounded align-middle text-lavanda hover:bg-entrada hover:text-creme", FOCO)}
          >
            <GripVertical aria-hidden className="size-3.5" />
          </button>
        )}
        {editar ? (
          <input
            aria-label={`Nome de ${membro.nome}`}
            value={nome}
            maxLength={120}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setNome(membro.nome);
                e.currentTarget.blur();
              }
            }}
            onBlur={() => (nome.trim() ? aoRenomear(nome) : setNome(membro.nome))}
            className="w-[84px] rounded-sm border-0 bg-transparent px-0.5 py-0.5 font-semibold sm:w-[110px] text-inherit outline-none focus:bg-entrada focus:outline-2 focus:outline-ouro"
          />
        ) : (
          membro.nome
        )}
        {membro.cobertura && (
          <small className="ml-1 rounded bg-info/15 px-1 text-[10px] font-semibold text-info" title="Entrou na escala para cobrir outras pessoas">
            cobertura
          </small>
        )}
        {membro.chegada_padrao && (
          <small className="ml-1 text-[10px] font-semibold text-lavanda">
            {horaParaChegada(membro.chegada_padrao)}
          </small>
        )}
        {area && (
          <small className="ml-1 rounded bg-acento-suave px-1 text-[10px] font-semibold text-ouro-claro" data-teste="area">
            {area}
          </small>
        )}
      </td>
      {membro.dias.map((d, j) => (
        <Celula
          key={d.data}
          membro={membro}
          dia={d}
          r={r}
          c={j}
          limites={{ linhas: totalLinhas, colunas: totalColunas }}
          editar={editar && d.data >= limite.min && d.data <= limite.max}
          selecionada={selecionada === d.data}
          aoSelecionar={() => aoSelecionar(d.data)}
          aoConfirmar={(t) => aoConfirmar(j, t)}
          tabela={tabela}
        />
      ))}
      <td
        className="numero border-b border-borda px-1 text-center font-bold text-ouro-claro"
        title={`${membro.ferias} dia(s) de férias · ${membro.banco_horas ?? 0} folga(s) de banco de horas${membro.faltas ? ` · ${membro.faltas} falta(s)` : ""}`}
      >
        {membro.folgas}
        {membro.ferias > 0 && (
          <small className="ml-0.5 text-[9px] font-medium text-lavanda">
            +{membro.ferias}FÉ
          </small>
        )}
        {(membro.banco_horas ?? 0) > 0 && (
          <small className="ml-0.5 text-[9px] font-medium text-ouro-claro">
            +{membro.banco_horas}BH
          </small>
        )}
      </td>
    </tr>
  );
}

function Celula({
  membro,
  dia,
  r,
  c,
  limites,
  editar,
  selecionada,
  aoSelecionar,
  aoConfirmar,
  tabela,
}: {
  membro: EscalaMembroMes;
  dia: EscalaDiaMembro;
  r: number;
  c: number;
  limites: { linhas: number; colunas: number };
  editar: boolean;
  selecionada: boolean;
  aoSelecionar(): void;
  aoConfirmar(texto: string): boolean;
  tabela: React.RefObject<HTMLDivElement | null>;
}) {
  const texto = textoDaGrade(membro, dia);
  const grade = useContext(GradeCtx);
  const naFaixa = !!grade?.faixa && (grade.faixa.r0 !== grade.faixa.r1 || grade.faixa.c0 !== grade.faixa.c1) && dentroDaFaixa(grade.faixa, r, c);
  /** false = recusado/desviado (FJ abre o motivo no painel): a célula volta e o foco não anda */
  const confirmar = (t: string): boolean => {
    const ok = aoConfirmar(t);
    if (!ok) setValor(texto);
    return ok;
  };
  const [valor, setValor] = useState(texto);
  useEffect(() => setValor(texto), [texto]);
  /** a tecla de navegação já gravou: o blur que vem em seguida não grava de novo */
  const jaGravou = useRef(false);
  const segunda = new Date(`${dia.data}T12:00:00Z`).getUTCDay() === 1;
  const fora = dia.status === "fora";
  const rotulo = `${membro.nome}, dia ${formatarData(dia.data)}`;

  function tecla(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setValor(texto);
      jaGravou.current = true;
      e.currentTarget.blur();
      return;
    }
    const el = e.currentTarget;
    // Delete/Backspace com várias células selecionadas e o texto todo marcado: apaga a seleção inteira
    if ((e.key === "Delete" || e.key === "Backspace") && el.selectionStart === 0 && el.selectionEnd === el.value.length && grade?.limpar()) {
      e.preventDefault();
      jaGravou.current = true;
      el.blur();
      return;
    }
    // Shift+setas: estende a seleção (sem gravar), como no Excel
    if (e.shiftKey && e.key.startsWith("Arrow")) {
      const dl = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      const dc = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const f = grade?.faixa;
      const r1 = Math.max(0, Math.min(limites.linhas - 1, (f ? f.r1 : r) + dl));
      const c1 = Math.max(0, Math.min(limites.colunas - 1, (f ? f.c1 : c) + dc));
      if (!f) grade?.iniciar(r, c, false);
      grade?.estender(r1, c1);
      e.preventDefault();
      return;
    }
    if (!teclaNavega(e.key)) return;
    const prox = proximaCelula({ linha: r, coluna: c }, e.key, limites, {
      inicio: el.selectionStart ?? 0,
      fim: el.selectionEnd ?? 0,
      tamanho: el.value.length,
    });
    if (!prox) return;
    e.preventDefault();
    if (!confirmar(el.value)) {
      jaGravou.current = true;
      el.blur();
      return;
    }
    const alvo = tabela.current?.querySelector<HTMLInputElement>(
      `input[data-r="${prox.linha}"][data-c="${prox.coluna}"]`,
    );
    if (alvo && alvo !== el) {
      jaGravou.current = true;
      alvo.focus();
    }
  }

  return (
    <td
      className={clsx(
        "border-b border-borda p-0 text-center",
        segunda && "border-l-2 border-l-borda-forte",
        fora && "bg-cartao-2/60",
        dia.status === "folga" && "bg-folga-suave",
        dia.status === "ferias" && "bg-acento-suave",
        dia.status === "banco_horas" && "bg-ouro/15",
        dia.falta === "injustificada" && "bg-falta",
        dia.falta === "justificada" && "bg-falta-j-suave",
        dia.ajustado && "shadow-[inset_0_0_0_2px_var(--color-ouro)]",
        selecionada && "outline-2 -outline-offset-2 outline-creme",
        dia.substituto && "bg-info/10!",
        naFaixa && "bg-ouro/20! shadow-[inset_0_0_0_1px_var(--color-ouro)]",
      )}
      onMouseDown={(e) => editar && grade?.iniciar(r, c, e.shiftKey)}
      onMouseEnter={() => editar && grade?.arrastar(r, c)}
      data-data={dia.data}
      data-status={dia.status}
      data-ajustado={dia.ajustado ? "1" : undefined}
      data-falta={dia.falta ?? undefined}
    >
      {fora ? (
        <span className="block py-1 text-lavanda-escuro" title="Fora da escala">
          ·
        </span>
      ) : (
        <input
          value={valor}
          maxLength={40}
          readOnly={!editar}
          data-r={r}
          data-c={c}
          aria-label={rotulo}
          title={dia.substituto ? `Coberto por ${dia.substituto}` : (dia.motivo ?? undefined)}
          onPaste={(e) => {
            if (!editar) return;
            if (grade?.colar(r, c, e.clipboardData.getData("text/plain"))) {
              e.preventDefault();
              jaGravou.current = true;
              e.currentTarget.blur();
            }
          }}
          onChange={(e) => setValor(e.target.value)}
          onFocus={(e) => {
            aoSelecionar();
            e.currentTarget.select();
          }}
          onClick={aoSelecionar}
          onBlur={(e) => {
            if (jaGravou.current) jaGravou.current = false;
            else if (editar) confirmar(e.currentTarget.value);
          }}
          onKeyDown={editar ? tecla : undefined}
          className={clsx(
            "block w-[34px] rounded-none border-0 bg-transparent px-0 py-1.5 text-center text-[11px] text-creme outline-none",
            "focus:outline-2 focus:-outline-offset-2 focus:outline-ouro",
            dia.status === "folga" && "font-bold text-perigo",
            dia.status === "ferias" && "font-bold text-lavanda",
            dia.status === "banco_horas" && "font-bold text-ouro-claro",
            dia.falta === "injustificada" && "font-bold text-tinta-falta!",
            dia.falta === "justificada" && "font-bold text-falta-j!",
            dia.substituto && "font-bold text-info!",
            !editar && "cursor-default",
          )}
        />
      )}
    </td>
  );
}

// ------------------------------------------------------------------ legenda

function Legenda() {
  const item = (codigo: string, rotulo: string, classe: string) => (
    <li className="flex items-center gap-1.5">
      <span
        aria-hidden
        className={clsx(
          "inline-flex h-5 min-w-7 items-center justify-center rounded-[5px] border border-borda px-1 text-[10px] font-bold",
          classe,
        )}
      >
        {codigo}
      </span>
      {rotulo}
    </li>
  );
  return (
    <ul
      aria-label="Legenda da escala"
      data-teste="legenda-escala"
      className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-lavanda"
    >
      {item("17h", "Trabalha (chegada do dia)", "bg-cartao text-creme")}
      {item("F", "Folga", "bg-folga-suave text-perigo")}
      {item("FÉ", "Férias", "bg-acento-suave text-lavanda")}
      {item("BH", "Folga de banco de horas", "bg-ouro/15 text-ouro-claro")}
      {item("FJ", "Falta justificada", "bg-falta-j-suave text-falta-j")}
      {item("FI", "Falta injustificada", "bg-falta text-tinta-falta")}
      {item(
        "",
        "Ajustado à mão",
        "bg-cartao shadow-[inset_0_0_0_2px_var(--color-ouro)]",
      )}
    </ul>
  );
}

// ------------------------------------------------------------------ painel

function PainelDia({
  mes,
  sel,
  ocupado,
  aoGravar,
  pedirJustificativa,
  aoConsumirPedido,
}: {
  mes: EscalaMes;
  sel: {
    setor: EscalaSetorMes;
    membro: EscalaMembroMes;
    dia: EscalaDiaMembro;
    j: number;
  } | null;
  ocupado: boolean;
  aoGravar(
    funcionarioId: string,
    data: string,
    status: StatusAjusteEscala | null,
    chegada: string | null,
  ): void;
  pedirJustificativa: string | null;
  aoConsumirPedido(): void;
}) {
  const avisos = useAvisos();
  const trocar = useTrocarFolga();
  const registrarFalta = useRegistrarFalta();
  const removerFalta = useRemoverFalta();
  const faltas = useFaltas(mes.inicio, mes.fim);
  const [formJustificada, setFormJustificada] = useState(false);
  const [motivoFalta, setMotivoFalta] = useState("");
  const [anexo, setAnexo] = useState<File | null>(null);
  const motivoRef = useRef<HTMLInputElement>(null);
  const [chegada, setChegada] = useState("");
  const [outro, setOutro] = useState("");
  const [outraData, setOutraData] = useState("");
  const chave = sel ? `${sel.membro.funcionario_id}|${sel.dia.data}` : "";
  const chegadaAtual = sel
    ? horaParaChegada(
        chegadaDoAjuste(sel.membro, sel.dia) ?? sel.membro.chegada_padrao,
      )
    : "";
  useEffect(() => {
    setChegada(chegadaAtual);
    setOutro("");
    setOutraData("");
  }, [chave, chegadaAtual]);
  useEffect(() => {
    setFormJustificada(false);
    setMotivoFalta("");
    setAnexo(null);
  }, [chave]);
  useEffect(() => {
    if (pedirJustificativa && pedirJustificativa === chave) {
      setFormJustificada(true);
      aoConsumirPedido();
      setTimeout(() => motivoRef.current?.focus(), 0);
    }
  }, [pedirJustificativa, chave, aoConsumirPedido]);

  if (!sel) {
    return (
      <div
        className="mt-3 flex min-h-[64px] items-center rounded-entrada bg-acento-suave/60 px-3 text-sm text-lavanda"
        data-teste="painel-dia"
      >
        Clique em uma célula da grade para ver as opções daquela pessoa e dia.
      </div>
    );
  }
  const { membro, dia, setor, j } = sel;
  const ajusteStatus: StatusAjusteEscala | null =
    dia.origem === "ajuste" && dia.status !== "fora" ? dia.status : null;
  const chegadaAj = chegadaDoAjuste(membro, dia);
  const foraLimite =
    dia.data < somarDias(mes.hoje, -62) || dia.data > somarDias(mes.hoje, 366);
  const estado =
    dia.status === "fora"
      ? "Fora da escala (antes da data-âncora ou fora do vínculo)"
      : dia.falta === "justificada"
        ? "Falta justificada (sem comissão no dia)"
        : dia.falta === "injustificada"
          ? "Falta injustificada (sem comissão no dia)"
          : foraLimite
        ? "Fora do limite de ajuste (hoje − 62 a hoje + 366 dias)"
        : ajusteStatus === "folga"
          ? "Folga ajustada"
          : ajusteStatus === "trabalha"
            ? "Trabalha (ajustado)"
            : ajusteStatus === "ferias"
              ? "Férias ajustadas"
              : ajusteStatus === "banco_horas"
                ? "Folga de banco de horas (as horas do dia saem do banco)"
                : `Automático (${dia.status === "folga" ? "folga" : "trabalha"})`;
  const semana = DIAS_SEMANA[mes.dias[j]?.dia_semana ?? 0];
  const comFalta = !!dia.falta;
  const fora = dia.status === "fora" || foraLimite || comFalta;
  const registroFalta = (faltas.data ?? []).find(
    (f) => f.funcionario_id === membro.funcionario_id && f.data === dia.data,
  );
  /** por que não dá para lançar falta neste dia (o banco recusaria) */
  const bloqueioFalta =
    dia.status === "fora"
      ? "Dia fora da escala"
      : dia.data > mes.hoje
        ? "Falta só em dia que já chegou (hoje ou antes)"
        : dia.data < somarDias(mes.hoje, -366)
          ? "Data fora do limite"
          : dia.status === "folga"
            ? "Dia de folga na escala"
            : dia.status === "ferias"
              ? "Dia de férias"
              : dia.status === "banco_horas"
                ? "Folga de banco de horas"
                : null;
  const ocupadoFalta = registrarFalta.isPending || removerFalta.isPending;

  async function lancarFalta(tipo: "justificada" | "injustificada") {
    if (tipo === "justificada" && !motivoFalta.trim()) {
      avisos.erro(new Error("Informe o motivo"));
      motivoRef.current?.focus();
      return;
    }
    try {
      let arquivo: Blob | null = null;
      if (tipo === "justificada" && anexo) {
        if (anexo.size > 5 * 1024 * 1024)
          throw new Error("Arquivo grande demais (máximo 5 MB)");
        arquivo = anexo.type.startsWith("image/")
          ? await comprimirImagem(anexo)
          : anexo;
      }
      const r = await registrarFalta.mutateAsync({
        funcionarioId: membro.funcionario_id,
        data: dia.data,
        tipo,
        motivo: tipo === "justificada" ? motivoFalta : null,
        arquivo,
        nomeArquivo: anexo?.name ?? null,
      });
      if (r.anexoErro)
        avisos.info(
          "Falta registrada, mas o anexo não foi enviado. Tente anexar de novo mais tarde.",
        );
      else
        avisos.sucesso(
          `${tipo === "justificada" ? "Falta justificada" : "Falta injustificada"} de ${membro.nome} registrada`,
        );
      setFormJustificada(false);
      setMotivoFalta("");
      setAnexo(null);
    } catch (e) {
      avisos.erro(e);
    }
  }

  async function tirarFalta() {
    try {
      await removerFalta.mutateAsync({
        funcionarioId: membro.funcionario_id,
        data: dia.data,
      });
      avisos.sucesso("Falta removida");
    } catch (e) {
      avisos.erro(e);
    }
  }
  const outros = mes.setores.flatMap((s) =>
    s.membros
      .filter((x) => x.funcionario_id !== membro.funcionario_id)
      .map((x) => ({ s, x })),
  );

  function aplicarChegada() {
    const v = normT(chegada);
    const hora = chegadaParaHora(v);
    const nova = hora && hora !== membro.chegada_padrao ? hora : null;
    if (nova === chegadaAj) return;
    aoGravar(membro.funcionario_id, dia.data, ajusteStatus, nova);
  }

  async function fazerTroca() {
    if (!outro && !outraData) {
      avisos.erro(new Error("Informe o outro funcionário ou o outro dia"));
      return;
    }
    try {
      await trocar.mutateAsync({
        funcionarioA: membro.funcionario_id,
        dataA: dia.data,
        funcionarioB: outro || null,
        dataB: outraData || null,
      });
      avisos.sucesso("Folga trocada.");
      setOutro("");
      setOutraData("");
    } catch (e) {
      avisos.erro(e);
    }
  }

  const botao = (
    rotulo: string,
    status: StatusAjusteEscala | null,
    ativo: boolean,
  ) => (
    <button
      type="button"
      disabled={fora || ocupado}
      aria-pressed={ativo}
      onClick={() =>
        aoGravar(membro.funcionario_id, dia.data, status, chegadaAj)
      }
      className={clsx(
        "min-h-8 rounded-pilula border px-3 text-[13px] font-semibold transition-colors disabled:opacity-60",
        FOCO,
        ativo
          ? "border-ouro bg-ouro text-tinta-ouro"
          : "border-borda bg-cartao text-creme hover:border-borda-forte",
      )}
    >
      {rotulo}
    </button>
  );

  return (
    <div
      className="mt-3 rounded-entrada bg-acento-suave p-3 text-sm"
      data-teste="painel-dia"
      aria-live="polite"
    >
      <p className="text-creme">
        <b>{membro.nome}</b> · {setor.nome} · dia {Number(dia.data.slice(8))} (
        {semana}) · <span data-teste="estado-dia">{estado}</span>
        {dia.motivo && <span className="text-lavanda"> · {dia.motivo}</span>}
        {registroFalta?.motivo && (
          <span className="text-lavanda"> · {registroFalta.motivo}</span>
        )}
      </p>
      {comFalta && (
        <p className="mt-1 text-xs text-lavanda">
          Para mudar folga, horário ou trocar este dia, remova a falta antes.
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {botao("Folga", "folga", ajusteStatus === "folga")}
        {botao("Trabalha", "trabalha", ajusteStatus === "trabalha")}
        {botao("Férias", "ferias", ajusteStatus === "ferias")}
        {botao("Folga BH", "banco_horas", ajusteStatus === "banco_horas")}
        {botao("Automático", null, !ajusteStatus && !fora)}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label
          className="flex items-center gap-2 text-[13px] text-creme"
          htmlFor="escala-chegada-dia"
        >
          Chegada neste dia
        </label>
        <Entrada
          id="escala-chegada-dia"
          value={chegada}
          maxLength={6}
          placeholder="ex.: 8"
          disabled={fora}
          onChange={(e) => setChegada(e.target.value)}
          onBlur={aplicarChegada}
          onKeyDown={(e) => e.key === "Enter" && aplicarChegada()}
          className="h-8! w-[90px]! text-sm!"
        />
        <Botao
          variante="secundario"
          tamanho="p"
          disabled={fora || !chegadaAj}
          onClick={() =>
            aoGravar(membro.funcionario_id, dia.data, ajusteStatus, null)
          }
        >
          Usar horário padrão
        </Botao>
      </div>
      <div
        className="mt-3 border-t border-borda pt-3"
        data-teste="painel-falta"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-creme">Falta</span>
          {comFalta ? (
            <>
              <span
                className={clsx(
                  "inline-flex min-h-7 items-center rounded-pilula px-3 text-[13px] font-bold",
                  dia.falta === "injustificada"
                    ? "bg-falta text-tinta-falta"
                    : "bg-falta-j-suave text-falta-j",
                )}
              >
                {dia.falta === "injustificada"
                  ? "Falta injustificada"
                  : "Falta justificada"}
              </span>
              {registroFalta?.anexo_nome && (
                <span className="text-xs text-lavanda">
                  anexo: {registroFalta.anexo_nome}
                </span>
              )}
              <Botao
                variante="secundario"
                tamanho="p"
                carregando={removerFalta.isPending}
                onClick={() => void tirarFalta()}
              >
                Remover falta
              </Botao>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!!bloqueioFalta || ocupadoFalta}
                aria-expanded={formJustificada}
                onClick={() => {
                  setFormJustificada((v) => !v);
                  setTimeout(() => motivoRef.current?.focus(), 0);
                }}
                className={clsx(
                  "min-h-8 rounded-pilula border px-3 text-[13px] font-semibold transition-colors disabled:opacity-60",
                  FOCO,
                  formJustificada
                    ? "border-falta-j bg-falta-j-suave text-falta-j"
                    : "border-borda bg-cartao text-creme hover:border-borda-forte",
                )}
              >
                Falta justificada
              </button>
              <button
                type="button"
                disabled={!!bloqueioFalta || ocupadoFalta}
                onClick={() => void lancarFalta("injustificada")}
                className={clsx(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-pilula border border-falta/60 bg-cartao px-3 text-[13px] font-semibold text-perigo transition-colors hover:bg-falta hover:text-tinta-falta disabled:opacity-60",
                  FOCO,
                )}
              >
                <UserX aria-hidden className="size-4" />
                Falta injustificada
              </button>
              {bloqueioFalta && (
                <span className="text-xs text-lavanda">{bloqueioFalta}</span>
              )}
            </>
          )}
        </div>
        {!comFalta && formJustificada && !bloqueioFalta && (
          <div className="mt-2 flex flex-wrap items-end gap-2 rounded-entrada border border-borda bg-cartao p-2.5">
            <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-lavanda">
              Motivo da falta justificada
              <Entrada
                ref={motivoRef}
                value={motivoFalta}
                maxLength={300}
                placeholder="ex.: atestado médico, luto"
                onChange={(e) => setMotivoFalta(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && void lancarFalta("justificada")
                }
                className="h-8! text-sm!"
              />
            </label>
            <label className="flex cursor-pointer flex-col gap-1 text-xs text-lavanda">
              Anexo (opcional)
              <span className="inline-flex h-8 max-w-[220px] items-center gap-1.5 truncate rounded-entrada border border-borda bg-entrada px-2.5 text-[13px] text-creme">
                <FileUp aria-hidden className="size-4 shrink-0" />
                <span className="truncate">
                  {anexo ? anexo.name : "Foto ou PDF"}
                </span>
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                aria-label="Anexo da falta (opcional)"
                onChange={(e) => setAnexo(e.target.files?.[0] ?? null)}
              />
            </label>
            <Botao
              tamanho="p"
              carregando={registrarFalta.isPending}
              onClick={() => void lancarFalta("justificada")}
            >
              Registrar falta
            </Botao>
          </div>
        )}
        <p className="mt-1.5 text-xs text-lavanda">
          Falta (com ou sem justificativa) tira a pessoa da comissão deste dia.
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-borda pt-3">
        <label className="flex flex-col gap-1 text-xs text-lavanda">
          Trocar folga com
          <Selecao
            value={outro}
            onChange={(e) => setOutro(e.target.value)}
            disabled={fora}
            className="h-8! min-w-[180px]! text-sm!"
          >
            <option value="">(ninguém — só mudar o dia)</option>
            {outros.map(({ s, x }) => (
              <option key={x.funcionario_id} value={x.funcionario_id}>
                {x.nome} · {s.nome}
              </option>
            ))}
          </Selecao>
        </label>
        <label className="flex flex-col gap-1 text-xs text-lavanda">
          e/ou outro dia
          <Entrada
            type="date"
            value={outraData}
            min={mes.inicio}
            max={mes.fim}
            disabled={fora}
            onChange={(e) => setOutraData(e.target.value)}
            className="h-8! w-[150px]! text-sm!"
          />
        </label>
        <Botao
          variante="secundario"
          tamanho="p"
          icone={<Repeat aria-hidden />}
          carregando={trocar.isPending}
          disabled={fora}
          onClick={() => void fazerTroca()}
        >
          Trocar folga
        </Botao>
      </div>
      <p className="mt-1.5 text-xs text-lavanda">
        Com outra pessoa: as duas trocam o que fazem neste dia (e no outro dia,
        se informado). Sem pessoa: a folga muda para o outro dia.
      </p>
    </div>
  );
}

/** Linha "nova pessoa" no fim do setor: escreva o nome (cadastrado ou novo) e Enter. */
function LinhaNova({
  setor,
  colunas,
  sugestoes,
  ocupado,
  aoAdicionar,
}: {
  setor: EscalaSetorMes;
  colunas: number;
  sugestoes: string[];
  ocupado: boolean;
  aoAdicionar(nome: string): void;
}) {
  const [nome, setNome] = useState("");
  const lista = `novos-${setor.id}`;
  return (
    <tr data-teste="linha-nova">
      <td className="sticky left-0 z-10 border-b border-borda bg-cartao px-2 py-1">
        <span className="flex items-center gap-1 text-xs text-lavanda">
          <Plus aria-hidden className="size-3.5 shrink-0" />
          <input
            aria-label={`Adicionar pessoa ao ${setor.nome}`}
            list={lista}
            value={nome}
            disabled={ocupado}
            placeholder="Adicionar pessoa"
            maxLength={120}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && nome.trim()) {
                aoAdicionar(nome);
                setNome("");
              }
            }}
            className="w-[96px] rounded-sm border-0 bg-transparent px-0.5 py-0.5 text-xs sm:w-[130px] text-creme outline-none placeholder:text-lavanda focus:bg-entrada focus:outline-2 focus:outline-ouro"
          />
          <datalist id={lista}>
            {sugestoes.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </span>
      </td>
      <td colSpan={colunas + 1} className="border-b border-borda bg-cartao px-2 text-[10px] text-lavanda">
        Digite o nome e Enter.
      </td>
    </tr>
  );
}

/** Uma linha abaixo da grade: quantas pessoas no 5x2 e quantas fora (o detalhe fica na dica do nome). */
function ResumoAlertas({ mes }: { mes: EscalaMes }) {
  const membros = mes.setores.flatMap((s) => s.membros);
  const fora = membros.filter((m) => m.escala_5x2 === false).length;
  const ok = membros.filter((m) => m.escala_5x2 === true).length;
  if (!fora && !ok) return null;
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-lavanda" data-teste="alertas-lei" role="status">
      <span className="font-semibold text-creme">Regra 5x2:</span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2 rounded-full bg-sucesso" />
        {ok} ok
      </span>
      {fora > 0 && (
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-perigo" />
          {fora} fora (7+ dias sem folga ou folgas a menos no mês)
        </span>
      )}
      <span>Passe o mouse no nome para ver o motivo.</span>
    </p>
  );
}
