'use client';

import { DocumentList } from '@/components/doclist/DocumentList';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import type { UploadRequest } from '@/components/doclist/useDocumentListController';
import { FlameIcon, SettingsIcon } from '@/components/icons/Icons';
import { SidebarNavLink } from '@/components/ui';
import { useProgressText } from '@/hooks/useProgressText';
import { DesktopRestartToUpdateItem } from '@/components/layout/DesktopUpdateItems';

const Brand = () => (
  <div className="flex items-center gap-2 min-w-0">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/icon.svg" alt="" className="w-5 h-5 shrink-0" aria-hidden="true" />
    <h1 className="hidden sm:block text-xs sm:text-sm font-bold truncate text-foreground tracking-tight">
      OpenReader
    </h1>
  </div>
);

export function HomeContent({ uploadTo }: { uploadTo?: UploadRequest } = {}) {
  const { text } = useInterfaceLanguage();
  const progress = useProgressText().text('progress');
  const appActions = (
    <div className="flex flex-col gap-0.5 w-full">
      <DesktopRestartToUpdateItem />
      <SidebarNavLink
        href="/app/progress"
        compact
        aria-label={progress}
        icon={<FlameIcon className="h-3.5 w-3.5" />}
        label={progress}
      />
      <SidebarNavLink
        href="/app/settings"
        compact
        aria-label={text('settings')}
        icon={<SettingsIcon className="h-3.5 w-3.5" />}
        label={text('settings')}
      />
    </div>
  );

  return (
    <div className="w-full h-full">
      <DocumentList brand={<Brand />} appActions={appActions} uploadTo={uploadTo} />
    </div>
  );
}
