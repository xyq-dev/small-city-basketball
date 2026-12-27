import type { WorkspaceConfiguration } from '../App';

export type NavigationGroup =
  | 'home'
  | 'events'
  | 'live'
  | 'library'
  | 'teams'
  | 'services'
  | 'posters'
  | 'applications'
  | 'system';
export interface WorkspaceNavItem {
  group: NavigationGroup;
  label: string;
  to: string;
  hint: string;
}

export function workspaceNavigation(workspace: WorkspaceConfiguration): WorkspaceNavItem[] {
  const team = Boolean(workspace.registration?.teamContext);
  if (team)
    return [
      { group: 'home', label: '工作台', to: '/', hint: '球队报名与本届参赛名单' },
      { group: 'teams', label: '球队与球员', to: '/my-team', hint: '长期成员与本届快照分开' },
      { group: 'services', label: '同城服务', to: '/services', hint: '球员预约与授权资料' },
      ...(workspace.posterStudio
        ? [
            {
              group: 'posters' as const,
              label: '海报工具',
              to: '/posters',
              hint: '预演不写正式赛程',
            },
          ]
        : []),
      { group: 'applications', label: '更多应用', to: '/applications', hint: '规划与其他已有入口' },
      ...(workspace.storageSettings?.platformOperator
        ? [
            {
              group: 'system' as const,
              label: '系统管理',
              to: '/system',
              hint: '平台配置与账号入口',
            },
          ]
        : []),
    ];
  return [
    { group: 'home', label: '工作台', to: '/', hint: '机构待办与今日赛程' },
    { group: 'events', label: '赛事中心', to: '/events', hint: '报名、排赛、记分（需选定赛事）' },
    ...(workspace.registration?.organizationId
      ? [
          {
            group: 'live' as const,
            label: '直播管理',
            to: '/live',
            hint: '本届视频号和各场推流配置',
          },
        ]
      : []),
    {
      group: 'library',
      label: '素材库',
      to: '/fan-library',
      hint: '首页直传和赛事投稿，不必先建赛事',
    },
    {
      group: 'teams',
      label: '球队与球员',
      to: workspace.registration ? '/teams' : '/roadmap/teams',
      hint: '长期成员与本届快照分开',
    },
    {
      group: 'services',
      label: '同城服务',
      to: workspace.yuwang ? '/yuwang' : '/services',
      hint: '本机构球场、开放时段与球员预约',
    },
    ...(workspace.posterStudio
      ? [{ group: 'posters' as const, label: '海报工具', to: '/posters', hint: '预演不写正式赛程' }]
      : []),
    {
      group: 'applications',
      label: '更多应用',
      to: '/applications',
      hint: '会员、扩展业务与规划入口',
    },
    ...(workspace.mode === 'mock' || workspace.storageSettings?.platformOperator
      ? [{ group: 'system' as const, label: '系统管理', to: '/system', hint: '平台配置与账号入口' }]
      : []),
  ];
}

export function activeWorkspaceGroup(path: string, team: boolean): NavigationGroup {
  if (path === '/') return 'home';
  if (path.startsWith('/system')) return 'system';
  if (!team && /^\/live\/?$/.test(path)) return 'live';
  if (path.startsWith('/fan-library')) return 'library';
  if (path.startsWith('/posters')) return 'posters';
  if (
    path.startsWith('/teams') ||
    path === '/my-team' ||
    path === '/roadmap/teams' ||
    path === '/players' ||
    path === '/player-data' ||
    path === '/player-bookings-admin' ||
    (team && path.startsWith('/entries/'))
  )
    return 'teams';
  if (['/services', '/courts'].includes(path) || path.startsWith('/yuwang')) return 'services';
  if (
    path.startsWith('/events') ||
    path.startsWith('/matches') ||
    path.startsWith('/entries/') ||
    [
      '/registration',
      '/scheduling',
      '/scoring',
      '/standings',
      '/broadcast',
      '/roadmap/registration',
      '/roadmap/schedule',
      '/roadmap/broadcast',
    ].includes(path)
  )
    return 'events';
  return 'applications';
}
