// Resumo do caso (aba Casos de teste): o que o .mds diz do caso e o tempo dele nas rodagens.
// Painel proprio (nao e o da aba Performance): a ideia e juntar aqui mais dados do caso com o tempo.
import type { ReactNode } from "react";
import { useHistoricoTempo } from "@/services/queries";
import { useFocoDeVolta } from "@/hooks/usePainel";
import { formatDateTime } from "@/lib/format";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatDuration } from "./PerformanceTab";
import { HistoricoTempoLista, origemDaBase } from "./TempoCasoPainel";

export function ResumoCasoPainel({ id, nome, aberto, onClose, children }: {
  id: string;
  nome: string;
  aberto: boolean;
  onClose: () => void;
  /** Dados do caso que a lista ja tem (chamados, descricao, desmarcado). */
  children?: ReactNode;
}) {
  const voltarFoco = useFocoDeVolta(aberto);
  const { data, isLoading, isError } = useHistoricoTempo(aberto ? id : null);
  const medicoes = data?.medicoes ?? [];
  const base = data?.base_segundos ?? null;
  const ultima = medicoes[0];

  return (
    <Sheet open={aberto} onOpenChange={(abrir) => { if (!abrir) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md" onCloseAutoFocus={voltarFoco}>
        <SheetHeader>
          <SheetTitle className="font-mono">CT [{id}]</SheetTitle>
          <SheetDescription>{nome || "Resumo do caso de teste"}</SheetDescription>
        </SheetHeader>

        {children && <div className="mt-4 space-y-2 text-sm">{children}</div>}

        <h3 className="mt-6 text-sm font-semibold">Tempo de execução</h3>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border p-3">
            <div className="text-xs text-muted-foreground">Tempo base</div>
            <div className="mt-0.5 font-mono text-lg font-semibold">{base ? formatDuration(base) : "—"}</div>
            {data && origemDaBase(data) && <div className="mt-0.5 text-xs text-muted-foreground">{origemDaBase(data)}</div>}
          </div>
          <div className="rounded-lg border border-border p-3">
            <div className="text-xs text-muted-foreground">Última rodagem</div>
            <div className="mt-0.5 font-mono text-lg font-semibold">{ultima ? formatDuration(ultima.segundos) : "—"}</div>
            {ultima && <div className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(ultima.medido_em)}</div>}
          </div>
        </div>

        <HistoricoTempoLista key={id} medicoes={medicoes} base={base} destaqueEm={ultima?.medido_em} isLoading={isLoading} isError={isError} />
      </SheetContent>
    </Sheet>
  );
}
