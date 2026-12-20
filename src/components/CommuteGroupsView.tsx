import React, { useState } from 'react';
import { Plus, Users, RefreshCw } from 'lucide-react';
import type { CommuteGroup } from '../types/trustride';
import { computeGroupFallbackPlan } from '../utils/trustride';

interface CommuteGroupsViewProps {
  groups: CommuteGroup[];
  onTogglePrimaryAvailable: (groupId: string) => void;
  onToggleBackupAvailable: (groupId: string) => void;
  onCreateGroup: (group: {
    name: string;
    organization: string;
    type: 'office' | 'college' | 'hospital';
    corridor: string;
    schedule: string;
    cadence: 'daily' | 'weekly';
    primaryDriverName: string;
    backupDriverName: string;
  }) => void;
  onSearchExternalForGroup: (groupId: string) => void;
}

export const CommuteGroupsView: React.FC<CommuteGroupsViewProps> = ({
  groups,
  onTogglePrimaryAvailable,
  onToggleBackupAvailable,
  onCreateGroup,
  onSearchExternalForGroup,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [type, setType] = useState<'office' | 'college' | 'hospital'>('office');
  const [corridor, setCorridor] = useState('');
  const [schedule, setSchedule] = useState('Mon–Fri · 08:30 AM');
  const [cadence, setCadence] = useState<'daily' | 'weekly'>('daily');
  const [primaryDriverName, setPrimaryDriverName] = useState('');
  const [backupDriverName, setBackupDriverName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !organization.trim() || !corridor.trim() || !primaryDriverName.trim() || !backupDriverName.trim()) {
      setFormError('Please fill in group name, organization, corridor, primary driver, and backup driver.');
      return;
    }
    setFormError(null);
    onCreateGroup({
      name: name.trim(),
      organization: organization.trim(),
      type,
      corridor: corridor.trim(),
      schedule: schedule.trim() || 'Daily · 08:30 AM',
      cadence,
      primaryDriverName: primaryDriverName.trim(),
      backupDriverName: backupDriverName.trim(),
    });
    setName('');
    setOrganization('');
    setCorridor('');
    setPrimaryDriverName('');
    setBackupDriverName('');
    setShowCreate(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">Daily Group Fallback Networks</h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Recurring college and office commute groups with assigned primary drivers, backup drivers, and automatic external escalation.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="h-10 px-4 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#0D5F59] inline-flex items-center gap-2 whitespace-nowrap transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {showCreate ? 'Close Form' : 'New Commute Group'}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-[#0F172A]">Create Recurring Commute Group</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="grp-name" className="block text-xs font-medium text-[#475569] mb-1">
                Group Name
              </label>
              <input
                id="grp-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Eastside BioLab Loop"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="grp-org" className="block text-xs font-medium text-[#475569] mb-1">
                College / Office Community
              </label>
              <input
                id="grp-org"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="e.g. Horizon Tech Campus"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="grp-type" className="block text-xs font-medium text-[#475569] mb-1">
                Community Type
              </label>
              <select
                id="grp-type"
                value={type}
                onChange={(e) => setType(e.target.value as 'office' | 'college' | 'hospital')}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <option value="office">Office Campus</option>
                <option value="college">College / University</option>
                <option value="hospital">Hospital / Shift Crew</option>
              </select>
            </div>

            <div>
              <label htmlFor="grp-corridor" className="block text-xs font-medium text-[#475569] mb-1">
                Route Corridor
              </label>
              <input
                id="grp-corridor"
                value={corridor}
                onChange={(e) => setCorridor(e.target.value)}
                placeholder="Pickup → Destination"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="grp-schedule" className="block text-xs font-medium text-[#475569] mb-1">
                Schedule
              </label>
              <input
                id="grp-schedule"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="grp-cadence" className="block text-xs font-medium text-[#475569] mb-1">
                Recurrence
              </label>
              <select
                id="grp-cadence"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as 'daily' | 'weekly')}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </div>

            <div>
              <label htmlFor="grp-primary" className="block text-xs font-medium text-[#475569] mb-1">
                Primary Driver
              </label>
              <input
                id="grp-primary"
                value={primaryDriverName}
                onChange={(e) => setPrimaryDriverName(e.target.value)}
                placeholder="Full name"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="grp-backup" className="block text-xs font-medium text-[#475569] mb-1">
                Assigned Backup Driver
              </label>
              <input
                id="grp-backup"
                value={backupDriverName}
                onChange={(e) => setBackupDriverName(e.target.value)}
                placeholder="Full name"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs text-[#B91C1C]">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-9 px-4 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#475569]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59]"
            >
              Save Group
            </button>
          </div>
        </form>
      )}

      <div className="space-y-4">
        {groups.map((group) => {
          const plan = computeGroupFallbackPlan(group);
          return (
            <section
              key={group.id}
              className="bg-white border border-[#E4E7EC] rounded-xl p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E4E7EC]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Users className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                    <h3 className="text-base font-semibold text-[#0F172A]">{group.name}</h3>
                    <span className="text-xs text-[#64748B]">
                      · {group.organization} · {group.cadence === 'daily' ? 'Daily' : 'Weekly'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">
                    {group.corridor} · {group.schedule} · {group.members.length} members
                  </p>
                </div>

                <div className="text-xs font-medium">
                  <span
                    className={
                      plan.tier === 'primary'
                        ? 'text-[#15803D]'
                        : plan.tier === 'group_backup'
                          ? 'text-[#0F766E]'
                          : 'text-[#B91C1C]'
                    }
                  >
                    {plan.tier === 'primary'
                      ? 'Primary Active'
                      : plan.tier === 'group_backup'
                        ? 'Group Backup Activated'
                        : 'External Search Triggered'}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                <div className="flex items-center justify-between gap-3 py-2 border-b md:border-b-0 md:border-r border-[#E4E7EC] md:pr-4">
                  <div>
                    <div className="text-xs text-[#64748B]">Primary Driver</div>
                    <div className="text-sm font-medium text-[#0F172A] tabular-nums">
                      {group.primaryDriverName} ({group.primaryDriverScore}/100)
                    </div>
                    <div className={`text-xs ${group.primaryAvailable ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                      {group.primaryAvailable ? 'Available' : 'Cancelled / Unavailable'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTogglePrimaryAvailable(group.id)}
                    className="h-8 px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F1F4F7] whitespace-nowrap transition-colors"
                  >
                    {group.primaryAvailable ? 'Simulate Cancel' : 'Restore'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 py-2 border-b md:border-b-0 md:border-r border-[#E4E7EC] md:pr-4">
                  <div>
                    <div className="text-xs text-[#64748B]">Internal Backup Driver</div>
                    <div className="text-sm font-medium text-[#0F172A] tabular-nums">
                      {group.backupDriverName} ({group.backupDriverScore}/100)
                    </div>
                    <div className={`text-xs ${group.backupAvailable ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                      {group.backupAvailable ? 'On standby' : 'Unavailable'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleBackupAvailable(group.id)}
                    className="h-8 px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F1F4F7] whitespace-nowrap transition-colors"
                  >
                    {group.backupAvailable ? 'Mark Busy' : 'Set Ready'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <p className="text-xs text-[#475569]">{plan.message}</p>
                  {plan.tier === 'external_network' && (
                    <button
                      type="button"
                      onClick={() => onSearchExternalForGroup(group.id)}
                      className="h-8 px-3 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59] inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Search External Network
                    </button>
                  )}
                </div>
              </div>

              {group.lastAlert && (
                <p className="mt-3 pt-3 border-t border-[#E4E7EC] text-xs text-[#475569]">
                  Latest notification: {group.lastAlert}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
