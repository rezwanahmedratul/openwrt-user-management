import React, { useEffect, useMemo, useState } from 'react';
import { Clock, FileUp, Pencil, Plus, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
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
  refreshNonce: number;
  initialGroupFilter?: string;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

export const DevicesPage: React.FC<DevicesPageProps> = ({
  account,
  refreshNonce,
  initialGroupFilter = 'ALL',
  onDraftStateChange,
  onNotify,
}) => {
  const admin = isAdmin(account);
  const canManageAny =
    admin || account.groupPermissions.some((p) => p.permission === 'MANAGE');

  const [groups, setGroups] = useState<Group[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedGroup, setSelectedGroup] = useState<string>(initialGroupFilter);
  const [statusFilter, setStatusFilter] = useState<'all' | 'allowed' | 'blocked'>('all');
  const [search, setSearch] = useState('');

  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedGroup(initialGroupFilter);
  }, [initialGroupFilter]);

  const loadData = async () => {
    try {
      const [gRes, dRes] = await Promise.all([api.getGroups(), api.getDevices()]);
      setGroups(gRes.groups);
      setDevices(dRes.devices);
      onDraftStateChange(dRes.draftState);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to load devices', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [refreshNonce]);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (selectedGroup === 'UNGROUPED' && d.groupId !== null) return false;
      if (selectedGroup !== 'ALL' && selectedGroup !== 'UNGROUPED' && d.groupId !== selectedGroup) {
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
    setBusyDeviceId(device.id);
    try {
      const res = await api.updateDevice(device.id, { enabled: nextEnabled });
      onDraftStateChange(res.draftState);
      onNotify(`${nextEnabled ? 'Allowed' : 'Blocked'} ${device.name}`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Unable to toggle device', 'error');
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleDeleteDevice = async (device: Device) => {
    setBusyDeviceId(device.id);
    try {
      const res = await api.deleteDevice(device.id);
      onDraftStateChange(res.draftState);
      onNotify(`Removed ${device.name} from draft`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Unable to remove device', 'error');
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleToggleGroup = async (group: Group, nextEnabled: boolean) => {
    setBusyGroupId(group.id);
    try {
      const res = await api.updateGroup(group.id, { enabled: nextEnabled });
      onDraftStateChange(res.draftState);
      onNotify(`${nextEnabled ? 'Enabled' : 'Disabled'} group ${group.name}`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Unable to update group', 'error');
    } finally {
      setBusyGroupId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Devices &amp; Groups
          </h1>
          <p className="text-sm text-ink-muted">
            Organize MAC allowlists by group, configure OpenWrt time schedules, and import entries in bulk.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {admin && (
            <button
              type="button"
              onClick={() => {
                setEditingGroup(null);
                setGroupModalOpen(true);
              }}
              className="h-9 px-3 rounded-md border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Group</span>
            </button>
          )}
          {canManageAny && (
            <>
              <button
                type="button"
                onClick={() => setBulkModalOpen(true)}
                className="h-9 px-3 rounded-md border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bulk Import</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingDevice(null);
                  setDeviceModalOpen(true);
                }}
                className="h-9 px-3.5 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Device</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Groups Grid */}
      <section aria-label="Device groups" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {groups.map((group) => {
          const isSelected = selectedGroup === group.id;
          const schedule = formatScheduleSummary(group);
          const manageable = canManageGroup(account, group.id);
          return (
            <div
              key={group.id}
              className={`rounded-lg border p-4 bg-surface transition-colors flex flex-col justify-between gap-3 ${
                isSelected ? 'border-ink' : 'border-hairline hover:border-hairline-strong'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedGroup(isSelected ? 'ALL' : group.id)}
                  className="text-left min-w-0 flex-1 space-y-1"
                >
                  <div className="text-sm font-semibold text-ink truncate">{group.name}</div>
                  <div className="text-xs text-ink-muted tabular-nums">
                    {group.allowedCount ?? 0} allowed · {group.deviceCount ?? 0} total
                  </div>
                </button>
                <ToggleSwitch
                  checked={group.enabled}
                  disabled={!manageable || busyGroupId === group.id}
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
                    className="inline-flex items-center gap-1 text-ink-muted hover:text-ink shrink-0"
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

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-md relative">
          <Search
            className="h-4 w-4 text-ink-subtle absolute left-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by device name, MAC, or group…"
            aria-label="Search devices"
            className="w-full h-9 pl-9 pr-3 rounded-md border border-hairline-strong bg-surface text-sm text-ink placeholder:text-ink-subtle focus:border-ink transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Group Filter Selector */}
          <select
            aria-label="Filter by group"
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="h-9 rounded-md border border-hairline-strong bg-surface px-3 text-xs font-medium text-ink"
          >
            <option value="ALL">All Groups ({devices.length})</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.deviceCount ?? 0})
              </option>
            ))}
            {admin && <option value="UNGROUPED">Ungrouped ({ungroupedCount})</option>}
          </select>

          {/* Segmented Status Filter */}
          <div className="inline-flex items-center p-0.5 rounded-md border border-hairline bg-surface-2">
            {(['all', 'allowed', 'blocked'] as const).map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`h-8 px-3 rounded text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-accent text-on-accent'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Devices Table (Desktop/Tablet) & Stacked List (Mobile) */}
      <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-ink-muted">Loading devices…</div>
        ) : filteredDevices.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-ink-muted">No devices match the current filter.</p>
            {canManageAny && (
              <button
                type="button"
                onClick={() => {
                  setEditingDevice(null);
                  setDeviceModalOpen(true);
                }}
                className="h-9 px-4 rounded-md bg-accent text-on-accent text-xs font-semibold"
              >
                Add Device
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-hairline bg-surface-2 text-xs text-ink-muted">
                    <th className="py-2.5 px-4 font-medium">Device Name</th>
                    <th className="py-2.5 px-4 font-medium">MAC Address</th>
                    <th className="py-2.5 px-4 font-medium">Group</th>
                    <th className="py-2.5 px-4 font-medium">Access</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-sm">
                  {filteredDevices.map((device) => {
                    const manageable = canManageGroup(account, device.groupId);
                    return (
                      <tr
                        key={device.id}
                        className="hover:bg-surface-2/50 transition-colors"
                      >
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
                              disabled={!manageable || busyDeviceId === device.id}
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
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={busyDeviceId === device.id}
                                onClick={() => void handleDeleteDevice(device)}
                                aria-label={`Remove ${device.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-status-err hover:bg-surface-hover disabled:opacity-35"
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

            {/* Mobile Stacked Rows */}
            <div className="md:hidden divide-y divide-hairline">
              {filteredDevices.map((device) => {
                const manageable = canManageGroup(account, device.groupId);
                return (
                  <div key={device.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-ink truncate">
                          {device.name}
                        </div>
                        <div className="text-xs font-mono text-ink-muted tabular-nums mt-0.5">
                          {device.mac}
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={device.enabled}
                        disabled={!manageable || busyDeviceId === device.id}
                        onChange={(next) => void handleToggleDevice(device, next)}
                        label={`Toggle internet access for ${device.name}`}
                        size="sm"
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-ink-subtle">
                      <span>
                        {device.groupName ?? 'Ungrouped'} · {device.enabled ? 'Allowed' : 'Blocked'}
                      </span>
                      {manageable && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDevice(device);
                              setDeviceModalOpen(true);
                            }}
                            className="text-ink-muted hover:text-ink font-medium"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busyDeviceId === device.id}
                            onClick={() => void handleDeleteDevice(device)}
                            className="text-ink-muted hover:text-status-err font-medium"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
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
          await loadData();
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
          await loadData();
        }}
      />

      <GroupModal
        open={groupModalOpen}
        group={editingGroup}
        canDelete={admin}
        onClose={() => setGroupModalOpen(false)}
        onSaved={async (msg) => {
          onNotify(msg);
          await loadData();
        }}
      />
    </div>
  );
};
