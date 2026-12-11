'use client';

import { Listbox } from '@headlessui/react';
import type {
  IconSize,
  ReadingStatusFilter,
  SortBy,
  SortDirection,
  ViewMode,
} from '@/types/documents';
import {
  IconsViewIcon,
  ListViewIcon,
  GalleryViewIcon,
  SearchIcon,
  HamburgerIcon,
} from './finderIcons';
import { ChevronUpDownIcon } from '@/components/icons/Icons';
import {
  PopoverRoot,
  PopoverSurface,
  PopoverTrigger,
  SearchField,
  SegmentedControl,
  SharedListboxButton,
  SharedListboxOption,
  SharedListboxOptions,
  Toolbar,
  ToolbarButton,
  ToolbarGroup,
  ToolbarSegment,
  Tooltip,
  cn,
  toolbarButtonStyles,
} from '@/components/ui';
import { useState, type ReactNode } from 'react';
import { formatDocumentSize } from '@/components/doclist/formatSize';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { interfaceItemCount, interfaceListeningGoal, interfaceListeningStreak } from '@/lib/shared/interface-language';
import { listeningGoalProgress } from '@/lib/shared/listening-goal';
import { useConfig } from '@/contexts/ConfigContext';

interface FinderToolbarProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  iconSize: IconSize;
  onIconSizeChange: (size: IconSize) => void;
  sortBy: SortBy;
  sortDirection: SortDirection;
  onSortByChange: (s: SortBy) => void;
  onSortDirectionToggle: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  statusFilter: ReadingStatusFilter;
  onStatusFilterChange: (status: ReadingStatusFilter) => void;
  onToggleSidebar: () => void;
  isSidebarOpen: boolean;
  showSortControls?: boolean;
  itemCount: number;
  totalSize: number;
  /** App-level content rendered at the far left (brand/logo). */
  leftSlot?: ReactNode;
}

const ICON_SIZES: Array<{ value: IconSize; label: string }> = [
  { value: 'sm', label: 'S' },
  { value: 'md', label: 'M' },
  { value: 'lg', label: 'L' },
  { value: 'xl', label: 'XL' },
];

function MobileOption({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</div>
      {children}
    </div>
  );
}

export function FinderToolbar({
  viewMode,
  onViewModeChange,
  iconSize,
  onIconSizeChange,
  sortBy,
  sortDirection,
  onSortByChange,
  onSortDirectionToggle,
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  onToggleSidebar,
  isSidebarOpen,
  showSortControls = true,
  itemCount,
  totalSize,
  leftSlot,
}: FinderToolbarProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const { language, text } = useInterfaceLanguage();
  const { listeningGoal, listeningStreak } = useConfig();
  const goalProgress = listeningGoalProgress(listeningGoal);
  const viewButtons: Array<{ value: ViewMode; label: string; Icon: typeof IconsViewIcon }> = [
    { value: 'icons', label: text('icons'), Icon: IconsViewIcon },
    { value: 'list', label: text('list'), Icon: ListViewIcon },
    { value: 'gallery', label: text('gallery'), Icon: GalleryViewIcon },
  ];
  const sortOptions: Array<{ value: SortBy; label: string; asc: string; desc: string }> = [
    { value: 'name', label: text('name'), asc: text('az'), desc: text('za') },
    { value: 'type', label: text('kind'), asc: text('az'), desc: text('za') },
    { value: 'date', label: text('modified'), asc: text('oldest'), desc: text('newest') },
    { value: 'size', label: text('size'), asc: text('smallest'), desc: text('largest') },
    { value: 'author', label: text('author'), asc: text('az'), desc: text('za') },
    { value: 'opened', label: text('opened'), asc: text('oldest'), desc: text('newest') },
  ];
  const statusOptions: Array<{ value: ReadingStatusFilter; label: string }> = [
    { value: 'any', label: text('anyStatus') },
    { value: 'reading', label: text('inProgress') },
    { value: 'unread', label: text('notStarted') },
  ];
  const currentSort = sortOptions.find((o) => o.value === sortBy) ?? sortOptions[0];
  const currentStatus = statusOptions.find((o) => o.value === statusFilter) ?? statusOptions[0];
  const directionLabel = sortDirection === 'asc' ? currentSort.asc : currentSort.desc;
  const CurrentViewIcon = viewButtons.find((b) => b.value === viewMode)?.Icon ?? IconsViewIcon;
  const closeSearch = () => {
    onQueryChange('');
    setSearchOpen(false);
  };

  return (
    <Toolbar>
      {searchOpen && (
        <div className="flex w-full items-center gap-2 sm:hidden">
          <SearchField
            autoFocus
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && closeSearch()}
            placeholder={text('search')}
            aria-label={text('searchDocuments')}
            className="flex-1 py-1.5"
            icon={<SearchIcon className="w-3.5 h-3.5" />}
          />
          <ToolbarButton onClick={closeSearch}>{text('cancel')}</ToolbarButton>
        </div>
      )}
      <div className={cn('items-center gap-1.5 sm:gap-2', searchOpen ? 'hidden sm:contents' : 'contents')}>
        {leftSlot && (
          <div className="shrink-0 flex items-center gap-2 pr-1 sm:pr-2 sm:border-r sm:border-line">
            {leftSlot}
          </div>
        )}

        <Tooltip label={isSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}>
          <ToolbarButton
            onClick={onToggleSidebar}
            active={isSidebarOpen}
            className="shrink-0"
            aria-pressed={isSidebarOpen}
            aria-label={text('toggleSidebar')}
          >
            <HamburgerIcon className="w-4 h-4" />
          </ToolbarButton>
        </Tooltip>

        <div className="hidden sm:contents">
        <ToolbarGroup>
          {viewButtons.map(({ value, label, Icon }) => {
            const active = viewMode === value;
            const isIconsToggle = value === 'icons';
            return (
              <div
                key={value}
                className={isIconsToggle ? 'relative group/icons inline-flex items-center' : 'inline-flex items-center'}
              >
                <Tooltip label={label}>
                  <ToolbarSegment
                    onClick={() => onViewModeChange(value)}
                    active={active}
                    aria-pressed={active}
                    aria-label={label}
                    className="w-7"
                  >
                    <Icon className="w-4 h-4" />
                  </ToolbarSegment>
                </Tooltip>
                {isIconsToggle && viewMode === 'icons' && (
                  <div
                    className="absolute top-full left-1/2 z-30 -translate-x-1/2 pt-1 opacity-0 pointer-events-none transition-opacity duration-fast group-hover/icons:opacity-100 group-hover/icons:pointer-events-auto group-focus-within/icons:opacity-100 group-focus-within/icons:pointer-events-auto"
                  >
                    <ToolbarGroup className="shadow-elev-2">
                      {ICON_SIZES.map(({ value: sizeValue, label: sizeLabel }) => {
                        const sizeActive = iconSize === sizeValue;
                        return (
                          <ToolbarSegment
                            key={sizeValue}
                            onClick={() => onIconSizeChange(sizeValue)}
                            active={sizeActive}
                            aria-pressed={sizeActive}
                            aria-label={`${text('iconSize')} ${sizeLabel}`}
                            className="min-w-[26px] px-1.5 font-semibold tracking-wide"
                          >
                            {sizeLabel}
                          </ToolbarSegment>
                        );
                      })}
                    </ToolbarGroup>
                  </div>
                )}
              </div>
            );
          })}
        </ToolbarGroup>

        {showSortControls && (
          <div className="flex items-center gap-1 shrink-0">
            <Tooltip label={text('reverseSort')}>
              <ToolbarButton
                onClick={onSortDirectionToggle}
                aria-label={`${directionLabel}, reverse sort order`}
                className="whitespace-nowrap"
              >
                {directionLabel}
              </ToolbarButton>
            </Tooltip>
            <Listbox value={sortBy} onChange={onSortByChange}>
              <Tooltip label={text('sortBy')}>
                <SharedListboxButton tone="toolbar" className="gap-1 min-w-[86px] justify-between">
                  <span>{currentSort.label}</span>
                  <ChevronUpDownIcon className="h-3 w-3 opacity-60" />
                </SharedListboxButton>
              </Tooltip>
              <SharedListboxOptions anchor="bottom end" tone="compact">
                {sortOptions.map((opt) => (
                  <SharedListboxOption
                    key={opt.value}
                    value={opt.value}
                    tone="compact"
                  >
                    {opt.label}
                  </SharedListboxOption>
                ))}
              </SharedListboxOptions>
            </Listbox>
          </div>
        )}
        <Listbox value={statusFilter} onChange={onStatusFilterChange}>
          <Tooltip label={text('filterByStatus')}>
            <SharedListboxButton
              tone="toolbar"
              aria-label={`${text('readingStatus')}: ${currentStatus.label}`}
              className="shrink-0 gap-1 min-w-[96px] justify-between"
            >
              <span className="flex items-center gap-1.5">
                {statusFilter !== 'any' && (
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
                )}
                {currentStatus.label}
              </span>
              <ChevronUpDownIcon className="h-3 w-3 opacity-60" />
            </SharedListboxButton>
          </Tooltip>
          <SharedListboxOptions anchor="bottom end" tone="compact">
            {statusOptions.map((opt) => (
              <SharedListboxOption key={opt.value} value={opt.value} tone="compact">
                {opt.label}
              </SharedListboxOption>
            ))}
          </SharedListboxOptions>
        </Listbox>
        </div>

        <div className="flex-1 min-w-0" />

        <span
          role="status"
          aria-live="polite"
          aria-label={`${interfaceItemCount(language, itemCount)}, ${formatDocumentSize(totalSize)}`}
          className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-soft"
        >
          <span className="sm:hidden">{itemCount}</span>
          <span className="hidden sm:inline">{interfaceItemCount(language, itemCount)}</span>
          <span className="mx-1 text-faint">•</span>
          {formatDocumentSize(totalSize)}
          {listeningStreak.streak > 0 ? (
            <>
              <span className="mx-1 text-faint">•</span>
              <span>{interfaceListeningStreak(language, listeningStreak.streak)}</span>
            </>
          ) : null}
          {goalProgress ? (
            <>
              <span className="mx-1 text-faint">•</span>
              <span className={goalProgress.met ? 'text-accent' : undefined}>
                {interfaceListeningGoal(language, goalProgress.heardMinutes, goalProgress.goalMinutes)}
              </span>
            </>
          ) : null}
        </span>

        <SearchField
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={text('search')}
          aria-label={text('searchDocuments')}
          className="hidden w-[160px] md:w-[200px] sm:flex"
          icon={<SearchIcon className="w-3.5 h-3.5" />}
        />

        {/* Phones: search and view/sort tuck behind two icon buttons. */}
        <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
          <ToolbarButton onClick={() => setSearchOpen(true)} aria-label={text('search')}>
            <SearchIcon className="w-4 h-4" />
          </ToolbarButton>
          <PopoverRoot className="relative">
            <PopoverTrigger className={toolbarButtonStyles()} aria-label={text('viewOptions')}>
              <CurrentViewIcon className="w-4 h-4" />
              <ChevronUpDownIcon className="ms-1 h-3 w-3 opacity-60" />
            </PopoverTrigger>
            <PopoverSurface anchor="bottom end" className="w-[min(20rem,calc(100vw-1rem))] space-y-3">
              <MobileOption label={text('view')}>
                <SegmentedControl
                  ariaLabel={text('view')}
                  value={viewMode}
                  onChange={onViewModeChange}
                  className="grid-cols-3"
                  options={viewButtons.map(({ value, label }) => ({ value, label }))}
                />
              </MobileOption>
              {viewMode === 'icons' && (
                <MobileOption label={text('iconSize')}>
                  <SegmentedControl
                    ariaLabel={text('iconSize')}
                    value={iconSize}
                    onChange={onIconSizeChange}
                    className="grid-cols-4"
                    options={ICON_SIZES}
                  />
                </MobileOption>
              )}
              {showSortControls && (
                <>
                  <MobileOption label={text('sortBy')}>
                    <SegmentedControl
                      ariaLabel={text('sortBy')}
                      value={sortBy}
                      onChange={onSortByChange}
                      className="grid-cols-3"
                      options={sortOptions.map(({ value, label }) => ({ value, label }))}
                    />
                  </MobileOption>
                  <MobileOption label={text('order')}>
                    <SegmentedControl
                      ariaLabel={text('order')}
                      value={sortDirection}
                      onChange={(dir) => dir !== sortDirection && onSortDirectionToggle()}
                      className="grid-cols-2"
                      options={[
                        { value: 'asc', label: currentSort.asc },
                        { value: 'desc', label: currentSort.desc },
                      ]}
                    />
                  </MobileOption>
                </>
              )}
              <MobileOption label={text('status')}>
                <SegmentedControl
                  ariaLabel={text('readingStatus')}
                  value={statusFilter}
                  onChange={onStatusFilterChange}
                  className="grid-cols-3"
                  options={statusOptions.map(({ value, label }) => ({
                    value,
                    label: value === 'any' ? text('anyShort') : label,
                  }))}
                />
              </MobileOption>
            </PopoverSurface>
          </PopoverRoot>
        </div>
      </div>
    </Toolbar>
  );
}
