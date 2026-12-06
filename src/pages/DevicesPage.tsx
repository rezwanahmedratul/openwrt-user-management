import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  FileUp,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { BulkImportModal } from '../components/BulkImportModal';
import { DeviceModal } from '../components/DeviceModal';
import { GroupModal } from '../components/GroupModal';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { api, ApiError } from '../lib/api-client';
import { formatScheduleSummary } from '../lib/format';
import { canManageGroup, isAdmin } from '../lib/rbac';
import type { Account, Device, DraftStateSummary, Group } from '../lib/types';

interface DevicesPageProps {
  account: Account;
  initialGroups: Group[];
  initialDevices: Device[];
  initialGroupFilter?: string;
  initialStatusFilter?: 'all' | 'allowed' | 'blocked';
  initialSearch?: string;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
  onInvalidate: () => Promise<void>;
}

export const DevicesPage: React.FC<DevicesPageProps> = ({
  account,
  initialGroups,
  initialDevices,
  initialGroupFilter = 'ALL',
  initialStatusFilter = 'all',
  initialSearch = '',
  onDraftStateChange,
  onNotify,
  onInvalidate,
}) => {
  const admin = isAdmin(account);
  const canManageAny =
    admin || account.groupPermissions.some((p) => p.permission === 'MANAGE');

  const [groups, setGroups] = useState<Group[]>(initialGroups);
  const [devices, setDevices] = useState<Device[]>(initialDevices);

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
  const [busyDeviceIds, setBusyDeviceIds] = useState<Set<string>>(() => new Set());
  const [busyGroupIds, setBusyGroupIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setGroups(initialGroups);
  }, [initialGroups]);

  useEffect(() => {
    setDevices(initialDevices);
  }, [initialDevices]);

  useEffect(() => {
    setSelectedGroup(initialGroupFilter);
  }, [initialGroupFilter]);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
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
  }, [devices, selectedGroup, statusFilter, search]);

  const ungroupedCount = useMemo(
    () => devices.filter((d) => d.groupId === null).length,
    [devices]
  );

  const handleToggleDevice = async (device: Device, nextEnabled: boolean) => {
    const prevDevices = devices;
    const prevGroups = groups;
    const delta = nextEnabled ? 1 : -1;

    // Optimistically flip the switch and update group allowedCount immediately
    setBusyDeviceIds((prev) => new Set(prev).add(device.id));
    setDevices((curr) =>
      curr.map((d) => (d.id === device.id ? { ...d, enabled: nextEnabled } : d))
    );
    if (device.groupId) {
      setGroups((curr) =>
        curr.map((g) =>
          g.id === device.groupId
            ? { ...g, allowedCount: Math.max(0, (g.allowedCount ?? 0) + delta) }
            : g
        )
      );
    }

    try {
      const res = await api.updateDevice(device.id, { enabled: nextEnabled });
      onDraftStateChange(res.draftState);
      if (res.device) {
        setDevices((curr) => curr.map((d) => (d.id === device.id ? res.device : d)));
      }
      onNotify(`${device.name} ${nextEnabled ? 'allowed' : 'blocked'}`);
      void onInvalidate();
    } catch (err) {
      // Roll back optimistic state on error
      setDevices(prevDevices);
      setGroups(prevGroups);
      onNotify(err instanceof ApiError ? err.message : 'Unable to update device', 'error');
    } finally {
      setBusyDeviceIds((prev) => {
        const next = new Set(prev);
        next.delete(device.id);
        return next;
      });
    }
  };

  const handleDeleteDevice = async (device: Device) => {
    setBusyDeviceIds((prev) => new Set(prev).add(device.id));
    try {
      const res = await api.deleteDevice(device.id);
      onDraftStateChange(res.draftState);
      onNotify(`Removed ${device.name}`);
      await onInvalidate();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Unable to remove device', 'error');
    } finally {
      setBusyDeviceIds((prev) => {
        const next = new Set(prev);
        next.delete(device.id);
        return next;
      });
    }
  };

  const handleToggleGroup = async (group: Group, nextEnabled: boolean) => {
    const prevGroups = groups;

    // Optimistically flip group toggle immediately
    setBusyGroupIds((prev) => new Set(prev).add(group.id));
    setGroups((curr) =>
      curr.map((g) => (g.id === group.id ? { ...g, enabled: nextEnabled } : g))
    );

    try {
      const res = await api.updateGroup(group.id, { enabled: nextEnabled });
      onDraftStateChange(res.draftState);
      if (res.group) {
        setGroups((curr) => curr.map((g) => (g.id === group.id ? res.group : g)));
      }
      onNotify(`${group.name} ${nextEnabled ? 'enabled' : 'paused'}`);
      void onInvalidate();
    } catch (err) {
      setGroups(prevGroups);
      onNotify(err instanceof ApiError ? err.message : 'Unable to update group', 'error');
    } finally {
      setBusyGroupIds((prev) => {
        const next = new Set(prev);
        next.delete(group.id);
        return next;
      });
    }
  };

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Header & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <h1 className="hidden lg:block text-2xl font-semibold tracking-tight text-ink">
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

      {/* Groups */}
      {groups.length > 0 && (
        <section
          aria-label="Device groups"
          className="flex sm:grid sm:grid-cols-2 xl:grid-cols-4 gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0 pb-0.5"
        >
          {groups.map((group) => {
            const isSelected = selectedGroup === group.id;
            const schedule = formatScheduleSummary(group);
            const manageable = canManageGroup(account, group.id);
            return (
              <div
                key={group.id}
                className={`snap-start shrink-0 w-[240px] sm:w-auto rounded-2xl p-4 bg-surface transition-all flex flex-col justify-between gap-3 border ${
                  isSelected
                    ? 'border-ink ring-1 ring-ink'
                    : 'border-hairline hover:border-hairline-strong'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedGroup(isSelected ? 'ALL' : group.id)}
                    className="text-left min-w-0 flex-1 space-y-1"
                  >
                    <div className="text-sm font-semibold text-ink truncate">{group.name}</div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {group.allowedCount ?? 0} / {group.deviceCount ?? 0} allowed
                    </div>
                  </button>
                  <ToggleSwitch
                    checked={group.enabled}
                    disabled={!manageable || busyGroupIds.has(group.id)}
                    onChange={(next) => void handleToggleGroup(group, next)}
                    label={`Enable group ${group.name}`}
                    size="sm"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline text-xs">
                  {schedule ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-muted truncate">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{schedule}</span>
                    </span>
                  ) : (
                    <span className="text-ink-subtle">Always on</span>
                  )}

                  {manageable && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGroup(group);
                        setGroupModalOpen(true);
                      }}
                      aria-label={`Configure group ${group.name}`}
                      className="h-8 px-2 -mr-2 inline-flex items-center gap-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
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

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by group"
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="hidden sm:block h-9 rounded-xl border border-hairline-strong bg-surface px-3 text-xs font-medium text-ink"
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
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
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
                    const busy = busyDeviceIds.has(device.id);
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
                              disabled={!manageable || busy}
                              onChange={(next) => void handleToggleDevice(device, next)}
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
                                disabled={busy}
                                onClick={() => void handleDeleteDevice(device)}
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

            {/* Mobile Native App Rows */}
            <div className="md:hidden divide-y divide-hairline">
              {filteredDevices.map((device) => {
                const manageable = canManageGroup(account, device.groupId);
                const busy = busyDeviceIds.has(device.id);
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
                        disabled={!manageable || busy}
                        onChange={(next) => void handleToggleDevice(device, next)}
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
                          disabled={busy}
                          onClick={() => void handleDeleteDevice(device)}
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
          </>
        )}
      </section>

      <DeviceModal
        open={deviceModalOpen}
        device={editingDevice}
        groups={groups}
        account={account}
        defaultGroupId={selectedGroup}
        onClose={() => setDeviceModalOpen(false)}
        onSaved={async (msg) => {
          onNotify(msg);
          await onInvalidate();
        }}
      />

      <BulkImportModal
        open={bulkModalOpen}
        groups={groups}
        account={account}
        defaultGroupId={selectedGroup}
        onClose={() => setBulkModalOpen(false)}
        onImported={async (msg) => {
          onNotify(msg);
          await onInvalidate();
        }}
      />

      <GroupModal
        open={groupModalOpen}
        group={editingGroup}
        canDelete={admin}
        onClose={() => setGroupModalOpen(false)}
        onSaved={async (msg) => {
          onNotify(msg);
          await onInvalidate();
        }}
      />
    </div>
  );
};
