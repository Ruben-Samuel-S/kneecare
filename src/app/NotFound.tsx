import { MapPinOff } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';

export function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <SectionCard>
        <EmptyState
          icon={MapPinOff}
          title="This page does not exist"
          description="Check the address, or go back to Home."
        >
          <Button asChild>
            <Link to="/">Go to Home</Link>
          </Button>
        </EmptyState>
      </SectionCard>
    </>
  );
}
