import React, { Suspense, lazy, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  FileUp,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { formatScheduleSummary } from '../lib/format';
import { canEditGroup, canManageGroup, isAdmin } from '../lib/rbac';
import type { Account, ClientPublishOp, Device, Group } from '../lib/types';
import { useDialogA11y, useIsMobile } from '../lib/ui-hooks';

const BulkImportModal = lazy(() =>
  import('../components/BulkImportModal').then((m) => ({ default: m.BulkImportModal }))
);
const DeviceModal = lazy(() =>
  import('../components/DeviceModal').then((m) => ({ default: m.DeviceModal }))
);
const GroupModal = lazy(() =>
  import('../components/GroupModal').then((m) => ({ default: m.GroupModal }))
);

interface DevicesPageProps {
  account: Account;
  groups: Group[];
  devices: Device[];
  initialGroupFilter?: string;
  initialStatusFilter?: 'all' | 'allowed' | 'blocked';
  initialSearch?: string;
  onStageAction: (summary: string, ops: ClientPublishOp[]) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

export const DevicesPage: React.FC<DevicesPageProps> = ({
  account,
  groups,
  devices,
  initialGroupFilter = 'ALL',
  initialStatusFilter = 'all',
  initialSearch = '',
  onStageAction,
  onNotify,
}) => {
  const admin = isAdmin(account);
  const canManageAny =
    admin || account.groupPermissions.some((p) => p.permission === 'MANAGE');

  const [selectedGroup, setSelectedGroup] = useState<string>(initialGroupFilter);
  const [statusFilter, setStatusFilter] = useState<'all' | 'allowed' | 'blocked'>(
    initialStatusFilter
  );
  const [search, setSearch] = useState(initialSearch);

  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [devicePendingDelete, setDevicePendingDelete] = useState<Device | null>(null);
  const isMobile = useIsMobile();
  const deferredSearch = useDeferredValue(search);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const [groupsExpanded, setGroupsExpanded] = useState(false);
  const [groupQuery, setGroupQuery] = useState('');
  useDialogA11y(
    Boolean(devicePendingDelete),
    () => setDevicePendingDelete(null),
    deleteDialogRef,
    false
  );

  useEffect(() => {
    setSelectedGroup(initialGroupFilter);
  }, [initialGroupFilter]);

  const filteredDevices = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return devices.filter((d) => {
      if (selectedGroup === 'UNGROUPED' && d.groupId !== null) return false;
      if (
        selectedGroup !== 'ALL' &&
        selectedGroup !== 'UNGROUPED' &&
        d.groupId !== selectedGroup
      ) {
        return false;
      }
      if (statusFilter === 'allowed' && !d.enabled) return false;
      if (statusFilter === 'blocked' && d.enabled) return false;
      if (q) {
        const hay = `${d.name} ${d.mac} ${d.groupName ?? 'ungrouped'}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [devices, selectedGroup, statusFilter, deferredSearch]);

  const ungroupedCount = useMemo(
    () => devices.filter((d) => d.groupId === null).length,
    [devices]
  );

  const enabledGroupCount = useMemo(
    () => groups.filter((g) => g.enabled).length,
    [groups]
  );

  const activeSelectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroup) ?? null,
    [groups, selectedGroup]
  );

  const filteredGroups = useMemo(() => {
    const q = groupQuery.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, groupQuery]);

  const handleToggleDevice = (device: Device, nextEnabled: boolean) => {
    onStageAction(`${nextEnabled ? 'Allowed' : 'Blocked'} ${device.name}`, [
      { kind: 'device.update', id: device.id, patch: { enabled: nextEnabled } },
    ]);
    onNotify(`${device.name} ${nextEnabled ? 'allowed' : 'blocked'} locally`);
  };

  const handleDeleteDevice = (device: Device) => {
    onStageAction(`Removed device ${device.name}`, [
      { kind: 'device.delete', id: device.id },
    ]);
    onNotify(`Removed ${device.name} locally`);
  };

  const handleToggleGroup = (group: Group, nextEnabled: boolean) => {
    onStageAction(`${nextEnabled ? 'Enabled' : 'Disabled'} group ${group.name}`, [
      { kind: 'group.update', id: group.id, patch: { enabled: nextEnabled } },
    ]);
    onNotify(`${group.name} ${nextEnabled ? 'enabled' : 'paused'} locally`);
  };

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Header & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="hidden md:block text-2xl font-semibold tracking-tight text-ink">
          Devices
        </h1>

        {canManageAny && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingDevice(null);
                setDeviceModalOpen(true);
              }}
              className="flex-1 sm:flex-none sm:order-3 h-11 sm:h-9 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover active:scale-[0.99] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap"
            >
              <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span>Add Device</span>
            </button>
            {admin && (
              <button
                type="button"
                onClick={() => {
                  setEditingGroup(null);
                  setGroupModalOpen(true);
                }}
                aria-label="New Group"
                className="sm:order-1 h-11 sm:h-9 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.99] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0"
              >
                <FolderPlus className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span>Group</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              aria-label="Bulk Import"
              className="sm:order-2 h-11 sm:h-9 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.99] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0"
            >
              <FileUp className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span>Import</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact Collapsible Groups Panel */}
      {groups.length > 0 && (
        <section aria-label="Device groups" className="rounded-2xl card-surface overflow-hidden">
          <button
            type="button"
            onClick={() => setGroupsExpanded((prev) => !prev)}
            aria-expanded={groupsExpanded}
            className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-2/40 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-sm font-semibold text-ink">Groups</span>
              <span className="text-xs text-ink-subtle tabular-nums">
                {groups.length} · {enabledGroupCount} active
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-xs text-ink-muted">
              <span className="hidden sm:inline">
                {groupsExpanded ? 'Hide' : 'Manage'}
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-150 ${
                  groupsExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </div>
          </button>

          {groupsExpanded && (
            <div className="border-t border-hairline">
              {groups.length > 5 && (
                <div className="px-4 py-2.5 border-b border-hairline bg-surface-2/30">
                  <div className="relative sm:max-w-xs">
                    <Search
                      className="h-3.5 w-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={groupQuery}
                      onChange={(e) => setGroupQuery(e.target.value)}
                      placeholder="Search groups…"
                      aria-label="Search groups"
                      className="w-full h-9 sm:h-8 pl-8 pr-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink placeholder:text-ink-subtle"
                    />
                  </div>
                </div>
              )}

              {filteredGroups.length === 0 ? (
                <div className="p-4 text-center text-xs text-ink-subtle">
                  No matching groups.
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-hairline">
                  {filteredGroups.map((group) => {
                    const isSelected = selectedGroup === group.id;
                    const schedule = formatScheduleSummary(group);
                    const manageable = canManageGroup(account, group.id);
                    return (
                      <div
                        key={group.id}
                        className={`px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                          isSelected ? 'bg-surface-2/70' : 'hover:bg-surface-2/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedGroup(isSelected ? 'ALL' : group.id)}
                          className="min-w-0 flex-1 text-left flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3"
                        >
                          <span className="text-xs font-semibold text-ink truncate">
                            {group.name}
                          </span>
                          <span className="text-[11px] text-ink-muted tabular-nums whitespace-nowrap">
                            {group.allowedCount ?? 0} / {group.deviceCount ?? 0} allowed
                          </span>
                          {schedule ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle truncate">
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{schedule}</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-ink-subtle whitespace-nowrap">
                              Always on
                            </span>
                          )}
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <ToggleSwitch
                            checked={group.enabled}
                            disabled={!manageable}
                            onChange={(next) => handleToggleGroup(group, next)}
                            label={`Enable group ${group.name}`}
                            size="sm"
                          />
                          {canEditGroup(account, group.id) && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGroup(group);
                                setGroupModalOpen(true);
                              }}
                              aria-label={`Configure group ${group.name}`}
                              className="h-8 px-2 inline-flex items-center gap-1 rounded-lg text-xs text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                              <span className="hidden sm:inline">Edit</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Selected Group Quick Bar (when filtering by a specific group) */}
      {activeSelectedGroup && (
        <div className="rounded-2xl card-surface px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
            <span className="font-semibold text-ink truncate">{activeSelectedGroup.name}</span>
            <span className="text-ink-muted tabular-nums">
              {activeSelectedGroup.allowedCount ?? 0} / {activeSelectedGroup.deviceCount ?? 0} allowed
            </span>
            <span className="text-ink-subtle">
              {formatScheduleSummary(activeSelectedGroup) ?? 'Always on'}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <ToggleSwitch
              checked={activeSelectedGroup.enabled}
              disabled={!canManageGroup(account, activeSelectedGroup.id)}
              onChange={(next) => handleToggleGroup(activeSelectedGroup, next)}
              label={`Enable group ${activeSelectedGroup.name}`}
              size="sm"
            />
            {canManageGroup(account, activeSelectedGroup.id) && (
              <button
                type="button"
                onClick={() => {
                  setEditingGroup(activeSelectedGroup);
                  setGroupModalOpen(true);
                }}
                className="h-8 px-2.5 rounded-lg border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1"
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="relative flex-1 md:max-w-sm">
          <Search
            className="h-4 w-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or MAC…"
            aria-label="Search devices"
            className="w-full h-11 md:h-9 pl-10 pr-3.5 rounded-xl border border-hairline-strong bg-surface text-sm text-ink placeholder:text-ink-subtle focus:border-ink transition-colors"
          />
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            aria-label="Filter by group"
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="h-10 sm:h-9 rounded-xl border border-hairline-strong bg-surface px-3 text-xs font-medium text-ink"
          >
            <option value="ALL">All Groups ({devices.length})</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.deviceCount ?? 0})
              </option>
            ))}
            {admin && <option value="UNGROUPED">Ungrouped ({ungroupedCount})</option>}
          </select>

          <div className="w-full sm:w-auto grid grid-cols-3 md:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2">
            {(['all', 'allowed', 'blocked'] as const).map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`h-9 md:h-7 px-3 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    active ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Devices List / Table */}
      <section className="rounded-2xl card-surface overflow-hidden">
        {filteredDevices.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-ink-muted">No devices found.</p>
            <div className="flex items-center justify-center gap-2">
              {(selectedGroup !== 'ALL' || statusFilter !== 'all' || search.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGroup('ALL');
                    setStatusFilter('all');
                    setSearch('');
                  }}
                  className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover"
                >
                  Clear filters
                </button>
              )}
              {canManageAny && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDevice(null);
                    setDeviceModalOpen(true);
                  }}
                  className="h-11 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold"
                >
                  Add Device
                </button>
              )}
            </div>
          </div>
        ) : !isMobile ? (
          <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-hairline bg-surface-2/60 text-xs text-ink-muted">
                    <th className="py-3 px-4 font-medium">Name</th>
                    <th className="py-3 px-4 font-medium">MAC</th>
                    <th className="py-3 px-4 font-medium">Group</th>
                    <th className="py-3 px-4 font-medium">Access</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-sm">
                  {filteredDevices.map((device) => {
                    const manageable = canManageGroup(account, device.groupId);
                    return (
                      <tr key={device.id} className="hover:bg-surface-2/40 transition-colors">
                        <td className="py-3 px-4 font-medium text-ink whitespace-nowrap">
                          {device.name}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                          {device.mac}
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted whitespace-nowrap">
                          {device.groupName ?? 'Ungrouped'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2.5">
                            <ToggleSwitch
                              checked={device.enabled}
                              disabled={!manageable}
                              onChange={(next) => handleToggleDevice(device, next)}
                              label={`Toggle internet access for ${device.name}`}
                              size="sm"
                            />
                            <span
                              className={`text-xs font-medium ${
                                device.enabled ? 'text-ink' : 'text-ink-subtle'
                              }`}
                            >
                              {device.enabled ? 'Allowed' : 'Blocked'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {manageable ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDevice(device);
                                  setDeviceModalOpen(true);
                                }}
                                aria-label={`Edit ${device.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDevicePendingDelete(device)}
                                aria-label={`Remove ${device.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-status-err hover:bg-surface-hover disabled:opacity-35 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-ink-subtle">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
          </div>
        ) : (
            <div className="divide-y divide-hairline">
              {filteredDevices.map((device) => {
                const manageable = canManageGroup(account, device.groupId);
                return (
                  <div key={device.id} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={!manageable}
                        onClick={() => {
                          if (!manageable) return;
                          setEditingDevice(device);
                          setDeviceModalOpen(true);
                        }}
                        className="min-w-0 flex-1 text-left disabled:cursor-default"
                      >
                        <div className="text-sm font-semibold text-ink truncate">
                          {device.name}
                        </div>
                        <div className="text-xs font-mono text-ink-muted tabular-nums mt-0.5">
                          {device.mac}
                        </div>
                        <div className="text-xs text-ink-subtle mt-1">
                          {device.groupName ?? 'Ungrouped'} ·{' '}
                          {device.enabled ? 'Allowed' : 'Blocked'}
                        </div>
                      </button>

                      <ToggleSwitch
                        checked={device.enabled}
                        disabled={!manageable}
                        onChange={(next) => handleToggleDevice(device, next)}
                        label={`Toggle internet access for ${device.name}`}
                      />
                    </div>

                    {manageable && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDevice(device);
                            setDeviceModalOpen(true);
                          }}
                          className="h-10 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink active:bg-surface-hover inline-flex items-center justify-center gap-1.5"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDevicePendingDelete(device)}
                          className="h-10 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink-muted hover:text-status-err active:bg-surface-hover disabled:opacity-35 inline-flex items-center justify-center gap-1.5"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
        )}
      </section>

      {devicePendingDelete && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setDevicePendingDelete(null)}
            aria-hidden="true"
          />
          <div
            ref={deleteDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-device-title"
            className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl float-surface p-5 sm:p-6 pb-safe-sheet space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="delete-device-title" className="text-base font-semibold text-ink">
                  Remove device?
                </h2>
                <p className="text-xs font-mono text-ink-subtle mt-0.5">
                  {devicePendingDelete.name} · {devicePendingDelete.mac}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDevicePendingDelete(null)}
                aria-label="Close remove confirmation"
                className="h-9 w-9 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-ink-muted">
              This removes the device from your local draft configuration. You can still undo it before publishing.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setDevicePendingDelete(null)}
                className="h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = devicePendingDelete;
                  setDevicePendingDelete(null);
                  handleDeleteDevice(target);
                }}
                className="h-11 sm:h-9 px-4 rounded-xl bg-status-err text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40"
              >
                Remove Device
              </button>
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {deviceModalOpen && (
          <DeviceModal
            open={deviceModalOpen}
            device={editingDevice}
            groups={groups}
            existingDevices={devices}
            account={account}
            defaultGroupId={selectedGroup}
            onClose={() => setDeviceModalOpen(false)}
            onStageAction={onStageAction}
            onSaved={(msg) => {
              onNotify(msg);
            }}
          />
        )}

        {bulkModalOpen && (
          <BulkImportModal
            open={bulkModalOpen}
            groups={groups}
            existingDevices={devices}
            account={account}
            defaultGroupId={selectedGroup}
            onClose={() => setBulkModalOpen(false)}
            onStageAction={onStageAction}
            onImported={(msg) => {
              onNotify(msg);
            }}
          />
        )}

        {groupModalOpen && (
          <GroupModal
            open={groupModalOpen}
            group={editingGroup}
            existingGroups={groups}
            canDelete={admin}
            onClose={() => setGroupModalOpen(false)}
            onStageAction={onStageAction}
            onSaved={(msg) => {
              onNotify(msg);
            }}
          />
        )}
      </Suspense>
    </div>
  );
};
