const api = require('../../utils/api');
const ui = require('../../utils/ui');
const directory = require('../../utils/directory');
const { setupPage, scopeError } = require('./setup-page');
const notices = require('./schedule-notice');

const valid = (plan) =>
  plan.checks.length === 4 &&
  ['info', 'teams', 'schedule', 'venue'].every((key) =>
    plan.checks.some((c) => c.key === key && c.passed === true),
  );
const revisionPath = (page, plan) =>
  '/v1/orgs/' + page.orgId + '/schedule-revisions/' + api.uuid(plan.revisionId);

async function audience(page, plan) {
  if (!plan.revisionId) return plan.scheduleNotice ? notices.audience(plan.scheduleNotice) : [];
  const { data: r } = await api.getClient().request(revisionPath(page, plan));
  if (
    r.id !== plan.revisionId ||
    r.eventId !== page.eventId ||
    !r.isCurrent ||
    r.version !== plan.revisionVersion ||
    r.eventVersion !== plan.event.version
  )
    scopeError();
  const name = new Map(r.participants.map((p) => [p.entryId, p.teamName]));
  const courts = new Map(plan.courts.map((c) => [c.id, c.name]));
  return r.fixtures
    .slice()
    .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)))
    .map((f) => ({
      key: f.fixtureKey,
      home: name.get(f.homeEntryId) || '待定',
      away: name.get(f.awayEntryId) || '待定',
      court: courts.get(f.courtId) || '场地待定',
      time: ui.localTime(f.startsAt),
    }));
}
async function readVisibility(page) {
  const { data: d } = await api.getClient().request(page.base + '/directory');
  if (d.event?.id !== page.eventId || !Number.isSafeInteger(d.event.version)) scopeError();
  return {
    eventVersion: d.event.version,
    publicId: d.publication?.status === 'ACTIVE' ? d.publication.publicEventId : '',
    listed: !!d.listing,
    canList: d.capabilities?.canList === true,
  };
}
Page(
  setupPage({
    data: {
      passed: 0,
      readyToPublish: false,
      allowView: true,
      list: true,
      region: '',
      preview: false,
      fixtures: [],
      expanded: false,
    },
    async prepare(plan) {
      const preview = this.previewOnLoad;
      this.previewOnLoad = false;
      return {
        preview,
        early:
          !plan.revisionId && !plan.published && !!(plan.canPublishNotice || plan.scheduleNotice),
        fixtures: preview ? await audience(this, plan) : [],
        passed: plan.checks.filter((c) => c.passed).length,
        readyToPublish:
          valid(plan) && !!plan.revisionId && plan.canPublish === true && !plan.published,
        region: plan.organizer?.region || '',
        checks: plan.checks.map((c) => ({
          ...c,
          page:
            c.key === 'teams'
              ? 'organizer-teams'
              : c.key === 'schedule' && !/积分规则/.test(c.detail)
                ? 'organizer-import'
                : c.key === 'venue' && plan.event.venueName
                  ? 'schedule'
                  : 'event-setup',
        })),
      };
    },
    toggle(e) {
      if (!this.ready() || this.data.plan.published) return;
      const key = e.currentTarget.dataset.key;
      if (key === 'view')
        this.setData({
          allowView: !this.data.allowView,
          ...(this.data.allowView ? { list: false } : {}),
        });
      else if (key === 'list' && this.data.allowView) this.setData({ list: !this.data.list });
    },
    audience() {
      if (this.data.preview) return this.setData({ preview: false });
      return this.run(async (current) => {
        const fixtures = await audience(this, this.data.plan);
        if (current()) this.setData({ preview: true, fixtures });
      });
    },
    publish() {
      const { plan, allowView, list, readyToPublish, region, preview } = this.data;
      if (
        !readyToPublish ||
        !plan.canPublish ||
        plan.published ||
        !valid(plan) ||
        preview ||
        (!allowView && list)
      )
        return;
      const city = directory.normalizeCity(region);
      if (list && city === undefined)
        return this.setData({
          error: '地区名称不符合公开目录要求。请关闭上架选项，发布后在赛事设置中选择标准地区。',
        });
      return this.run(async (current) => {
        const op = await ui.confirmOp(
          this,
          '确认发布赛事',
          '「' +
            plan.event.name +
            '」共 ' +
            plan.matchCount +
            ' 场，发布后不能重抽。' +
            (plan.scheduleNotice ? '原公开赛程链接将失效。' : '') +
            (allowView
              ? list
                ? '将允许游客观赛并列入公开目录。'
                : '将开启公开观赛链接。'
              : '本次仅发布正式赛程。'),
        );
        const permitted = () => current() && op?.valid();
        if (!permitted()) return;
        const fresh = await this.readPlan();
        if (!permitted()) return;
        if (
          !fresh.canPublish ||
          fresh.published ||
          !valid(fresh) ||
          fresh.event.version !== plan.event.version ||
          fresh.revisionId !== plan.revisionId ||
          fresh.revisionVersion !== plan.revisionVersion ||
          fresh.matchCount !== plan.matchCount ||
          (fresh.organizer?.region || '') !== region
        ) {
          this.setData({ locked: true, error: '赛事资料或赛程有变化，请刷新核对后再发布。' });
          return;
        }
        const client = api.getClient();
        let stage = '发布正式赛程';
        let published = false;
        try {
          await client.request(revisionPath(this, plan) + '/publish', 'POST', {
            expectedEventVersion: plan.event.version,
            expectedRevisionVersion: plan.revisionVersion,
          });
          published = true;
          if (!permitted()) return;
          if (allowView) {
            stage = '开启公开观赛';
            let d = await readVisibility(this);
            if (!permitted()) return;
            if (!d.publicId) {
              await client.request(this.base + '/public-viewing-commands', 'POST', {
                type: 'ENABLE',
                expectedEventVersion: d.eventVersion,
              });
              if (!permitted()) return;
              d = await readVisibility(this);
              if (!d.publicId) throw new Error('未确认公开链接');
            }
            if (!permitted()) return;
            if (list && !d.listed) {
              stage = '列入公开目录';
              if (!d.canList) throw new Error('当前无上架权限或赛事状态不支持');
              await client.request(this.base + '/directory-commands', 'POST', {
                type: 'LIST',
                expectedEventVersion: d.eventVersion,
                reason: '主办方确认上架赛事',
                ...(city ? { displayCity: city } : {}),
              });
              if (!permitted()) return;
              const after = await readVisibility(this);
              if (!after.listed || after.publicId !== d.publicId)
                throw new Error('目录状态变化，请核对');
            }
          }
          if (current())
            this.setData({
              done: true,
              notice:
                '赛程已发布。' +
                (list ? '赛事已列入公开目录。' : allowView ? '公开观赛已开启。' : ''),
            });
        } catch (error) {
          if (current())
            this.setData({
              locked: true,
              notice:
                (published ? '赛程已发布。' : '赛程发布结果待核对。') +
                stage +
                ' 未确认，请先刷新，在赛事设置中继续。',
            });
          throw error;
        } finally {
          if (current() && !permitted())
            this.setData({ locked: true, notice: '操作已离开当前页面，请刷新核对发布状态。' });
        }
      });
    },
  }),
);
