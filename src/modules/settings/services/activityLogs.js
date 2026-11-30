import apiClient from '@/api/axios.config';

// A profile ID is a relative endpoint segment, never a supplied URL or tenant selector.
export function activityLogPath(userId = null) {
  if (userId === null || userId === undefined || userId === '') return 'activity-logs';
  const id = String(userId);
  if (!/^[1-9]\d*$/.test(id)) throw new TypeError('Invalid activity user ID');
  return `activity-logs/user/${id}`;
}

export async function fetchActivityLogs(userId, params, signal) {
  const response = await apiClient.get(activityLogPath(userId), { params, signal });
  return response.data;
}
