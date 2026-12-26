'use client';

import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/admin/admin-shell';
import { ApplicationEditor } from '@/components/admin/applications/application-editor';

export default function ApplicationPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <AdminShell>
      <ApplicationEditor key={id} id={id} />
    </AdminShell>
  );
}
