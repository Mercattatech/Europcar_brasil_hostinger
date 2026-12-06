export type SeoPermission =
  | 'seo.view'
  | 'seo.edit'
  | 'seo.publish'
  | 'seo.delete'
  | 'seo.redirect.manage'
  | 'seo.settings.manage'
  | 'seo.integration.manage'
  | 'seo.audit.view'
  | 'seo.translation.manage';

const ROLE_PERMISSIONS: Record<string, SeoPermission[]> = {
  ADMIN: [
    'seo.view',
    'seo.edit',
    'seo.publish',
    'seo.delete',
    'seo.redirect.manage',
    'seo.settings.manage',
    'seo.integration.manage',
    'seo.audit.view',
    'seo.translation.manage',
  ],
  VENDEDOR_ADMIN: [
    'seo.view',
    'seo.edit',
    'seo.publish',
    'seo.delete',
    'seo.redirect.manage',
    'seo.settings.manage',
    'seo.integration.manage',
    'seo.audit.view',
    'seo.translation.manage',
  ],
  MARKETING_MANAGER: [
    'seo.view',
    'seo.edit',
    'seo.publish',
    'seo.redirect.manage',
    'seo.audit.view',
    'seo.translation.manage',
  ],
  SEO_ANALYST: ['seo.view', 'seo.audit.view', 'seo.edit'],
  REVIEWER: ['seo.view', 'seo.publish', 'seo.audit.view'],
  EDITOR: ['seo.view', 'seo.edit'],
  TRANSLATOR: ['seo.view', 'seo.translation.manage'],
};

export function hasSeoPermissionForRole(role: string | null | undefined, perm: SeoPermission): boolean {
  const norm = String(role || '').trim().toUpperCase();
  const list = ROLE_PERMISSIONS[norm];
  return Array.isArray(list) && list.includes(perm);
}
