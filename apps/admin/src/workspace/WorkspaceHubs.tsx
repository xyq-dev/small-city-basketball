import { Link } from 'react-router-dom';
import type { WorkspaceConfiguration } from '../App';

type HubLink = { label: string; to: string; external?: boolean };
function Feature({
  title,
  links,
  note,
  children,
}: {
  title: string;
  links: HubLink[];
  note: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={`uir-feature ${title === '平台配置' ? 'uir-feature-stacked' : ''}`}>
      <h2>{title}</h2>
      <div className="uir-feature-body">
        <div className="uir-feature-links">
          {links.map((item) =>
            item.external ? (
              <a key={item.to} href={item.to}>
                {item.label}
              </a>
            ) : (
              <Link key={item.to} to={item.to}>
                {item.label}
              </Link>
            ),
          )}
        </div>
        {children}
      </div>
      <p>{note}</p>
    </section>
  );
}

export function WorkspaceHub({
  workspace,
  kind,
}: {
  workspace: WorkspaceConfiguration;
  kind: 'system' | 'applications' | 'services';
}) {
  const team = Boolean(workspace.registration?.teamContext);
  const staff = Boolean(workspace.registration) && !team;
  const platform = workspace.storageSettings?.platformOperator === true;
  const owner = staff && (workspace.role === 'ORG_OWNER' || workspace.role === 'ORG_ADMIN');
  const eventLink = (real: string, planned: string) => (staff ? real : planned);
  const titles = { system: '系统管理与扩展功能', applications: '更多应用', services: '同城服务' };
  const notes = {
    system: '平台配置与账号入口，操作范围以当前账号权限为准',
    applications: '已有服务与规划入口分别标注，选择需要的工作',
    services: '管理场馆开放时段，查看球员预约与授权资料',
  };
  return (
    <div className="uir-hub">
      <div className="uir-page-heading">
        <h1>{titles[kind]}</h1>
        <p>{notes[kind]}</p>
      </div>
      <div className="uir-feature-grid">
        {kind === 'services' ? (
          <>
            {workspace.yuwang && (
              <Feature
                title="场馆预约"
                links={[
                  { label: '球场与开放时段', to: '/yuwang' },
                  { label: '预约记录', to: '/yuwang' },
                ]}
                note="预约与付款状态分开；关闭时段前核对影响"
              />
            )}
            {staff && (
              <Feature
                title="赛事场地"
                links={[
                  { label: '机构场地', to: '/courts' },
                  { label: '排赛工作台', to: '/scheduling' },
                ]}
                note="管理赛事使用的场地，正式赛程仍从赛事发布"
              />
            )}
            <Feature
              title="球员服务"
              links={[
                { label: '球员预约', to: '/players' },
                { label: '球员数据授权', to: '/player-data' },
              ]}
              note="资料访问以球员授权与当前账号权限为准"
            />
          </>
        ) : (
          <>
            {kind === 'system' && (
              <Feature
                title="平台配置"
                links={
                  platform
                    ? [
                        { label: '对象存储', to: '/system/storage' },
                        { label: '定位与地图', to: '/system/location' },
                      ]
                    : []
                }
                note={
                  platform
                    ? '仅平台管理员可操作；保存、检测与启用分别执行'
                    : '当前账号没有平台配置权限'
                }
              />
            )}
            {kind === 'system' && (
              <Feature
                title="账号与权限"
                links={
                  workspace.mode === 'api'
                    ? [{ label: '登录与安全', to: '/account/wechat', external: true }]
                    : []
                }
                note="个人 ID 与邀请可从侧栏账号入口打开"
              >
                <span className="uir-feature-unavailable">统一管理员列表 / 日志中心 · 规划中</span>
              </Feature>
            )}
            <Feature
              title="会员与订单"
              links={[
                ...(owner
                  ? [
                      { label: '机构会员与权益', to: '/membership' },
                      { label: '采购订单', to: '/commerce' },
                    ]
                  : [{ label: '套餐与用量', to: '/roadmap/plan' }]),
                ...(platform
                  ? [
                      { label: '平台核款', to: '/platform/commerce', external: true },
                      { label: '平台会员', to: '/platform/membership', external: true },
                    ]
                  : []),
              ]}
              note={
                owner
                  ? '已有页面，价格、付款与权限沿用现有规则'
                  : '机构会员及订单需机构负责人或管理员权限'
              }
            />
            <Feature
              title="扩展业务"
              links={
                staff && workspace.mode === 'api'
                  ? [
                      { label: '跨城调度', to: '/dispatch' },
                      { label: '培训排课', to: '/training' },
                      { label: '保险运营', to: '/insurance' },
                      { label: '广告结算', to: '/sponsor-commerce' },
                    ]
                  : []
              }
              note={
                staff && workspace.mode === 'api'
                  ? '已有业务页面，操作权限由各业务核验'
                  : '请在已授权的机构工作空间使用'
              }
            />
            <Feature
              title="运营与内容"
              links={[
                ...(workspace.posterStudio ? [{ label: '海报制作', to: '/posters' }] : []),
                { label: '直播包装', to: eventLink('/broadcast', '/roadmap/broadcast') },
                { label: '内容与交付', to: '/roadmap/delivery' },
                { label: '球员授权数据', to: '/player-data' },
              ]}
              note="内容与交付仍为规划页，球员资料按授权访问"
            />
            <Feature
              title="规划入口"
              links={[
                { label: '工作人员', to: '/roadmap/staff' },
                { label: '赞助管理', to: '/roadmap/sponsors' },
                { label: '机构设置', to: '/roadmap/settings' },
              ]}
              note="这些入口为规划页，暂不提供对应管理操作"
            />
          </>
        )}
      </div>
    </div>
  );
}
