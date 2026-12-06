export const ACTION_TYPES = ['assign_owner', 'create_task', 'send_email', 'send_whatsapp', 'notify'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export interface AutomationAction {
  type: ActionType;
  params: Record<string, unknown>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasText = (v: unknown): boolean => typeof v === 'string' && v.trim().length > 0;

/** Structural validation used when saving an automation. */
export function validateActions(actions: unknown): string[] {
  if (!Array.isArray(actions)) return ['actions must be an array'];
  if (actions.length === 0) return ['actions must contain at least one action'];
  if (actions.length > 20) return ['actions can contain at most 20 actions'];
  const errors: string[] = [];
  for (const [i, a] of actions.entries()) {
    const at = `actions[${i}]`;
    if (!isObject(a)) {
      errors.push(`${at} must be an object`);
      continue;
    }
    if (!ACTION_TYPES.includes(a.type as ActionType)) {
      errors.push(`${at}.type must be one of ${ACTION_TYPES.join(', ')}`);
      continue;
    }
    const params = a.params === undefined ? {} : a.params;
    if (!isObject(params)) {
      errors.push(`${at}.params must be an object`);
      continue;
    }
    switch (a.type as ActionType) {
      case 'assign_owner':
        if (!hasText(params.role) && !hasText(params.teamId) && !(Array.isArray(params.userIds) && params.userIds.length > 0)) {
          errors.push(`${at}.params needs one of role, teamId or userIds`);
        }
        break;
      case 'create_task':
        if (!hasText(params.title)) errors.push(`${at}.params.title is required`);
        break;
      case 'send_email':
        if (!hasText(params.templateId) && !(hasText(params.subject) && hasText(params.html))) errors.push(`${at}.params needs templateId or subject + html`);
        break;
      case 'send_whatsapp':
        if (!hasText(params.templateName) && !hasText(params.templateId) && !hasText(params.text)) errors.push(`${at}.params needs templateName, templateId or text`);
        break;
      case 'notify':
        if (!hasText(params.title)) errors.push(`${at}.params.title is required`);
        break;
    }
  }
  return errors;
}
