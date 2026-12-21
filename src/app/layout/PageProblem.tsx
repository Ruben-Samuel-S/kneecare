import { RotateCw, TriangleAlert } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { useSession } from '@/store/session';

/** A page's code could not be downloaded (offline before it was cached, or a new release). */
const isLoadFailure = (message: string) =>
  /dynamically imported module|module script|Loading chunk|preload/i.test(message);

/** Shown instead of a page that crashed or did not load. */
export function PageProblem({ error }: { error: unknown }) {
  const recording = useSession((s) => s.recording !== 'idle');
  const message = error instanceof Error ? error.message : String(error);
  const load = isLoadFailure(message);
  return (
    <div role="alert" className="flex flex-col gap-6">
      <PageHeader title={load ? 'This page did not load' : 'Something went wrong'} />
      <SectionCard>
        <EmptyState
          icon={TriangleAlert}
          title={load ? 'The page could not be downloaded' : 'This page stopped working'}
          description={
            recording
              ? 'Your recording is still running. Open Live Session in the sidebar and stop it before you reload, or it is lost.'
              : load
                ? 'Check the internet connection, then reload.'
                : 'Saved sessions are safe. Reload the page, or open another one from the sidebar.'
          }
        >
          <Button onClick={() => window.location.reload()} disabled={recording}>
            <RotateCw aria-hidden="true" /> Reload page
          </Button>
        </EmptyState>
        <p className="text-center text-xs break-words text-muted-foreground">Details: {message}</p>
      </SectionCard>
    </div>
  );
}
