import type { Metadata } from 'next';
import { ProgressPage } from '@/components/progress/ProgressPage';

export const metadata: Metadata = {
  title: 'Progress',
};

export default function ProgressRoute() {
  return <ProgressPage />;
}
