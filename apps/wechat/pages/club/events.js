const { page, detail, path, post, check, club, ui } = require('./shared');
const registration = require('../../utils/registration');

function eventRows(rows) {
  return rows.map((r) => ({
    id: r.event.id,
    name: r.event.name,
    status: registration.stateLabel(r.event.status),
    progress: r.entry ? registration.stateLabel(r.entry.status) : '',
    canRegister: !!r.entry || r.capabilities?.canCreateEntry === true,
    rosterAvailable: r.event.status !== 'CANCELLED' && r.entry?.status !== 'WITHDRAWN',
  }));
}
Page(
  page('events', {
    data: { contexts: [], linked: null, items: [], nextCursor: null, selecting: false },
    async read(session) {
      const { club: c } = await detail(this._id, true);
      const contexts = session.teamContexts.map((x) => ({
        orgId: registration.id(x.orgId),
        teamId: registration.id(x.teamId),
        organizationName: x.organizationName,
        teamName: x.teamName,
      }));
      const linked =
        contexts.find((x) => c.official?.teamId === x.teamId && c.official.orgId === x.orgId) ||
        null;
      let items = [],
        nextCursor = null;
      if (linked) {
        const result = await registration.createRepository(linked.orgId).events(linked.teamId);
        items = eventRows(result.items);
        nextCursor = result.nextCursor;
      }
      return { club: c, contexts, linked, items, nextCursor, selecting: !linked };
    },
    choose() {
      if (this.canAct()) this.setData({ selecting: !this.data.selecting });
    },
    async associate(e) {
      if (!this.canAct() || !this.data.selecting) return;
      const team = this.data.contexts.find((t) => t.teamId === e.currentTarget.dataset.id);
      if (!team) return;
      const { orgId, teamId, organizationName, teamName } = team;
      const version = this.data.club.version;
      if (
        !(await ui.confirmOp(
          this,
          '确认关联参赛队伍',
          '将「' +
            this.data.club.name +
            '」关联到' +
            organizationName +
            '的「' +
            teamName +
            '」。不会自动报名或复制成员资料。',
        ))
      )
        return;
      if (this.data.club?.version !== version || !this.data.selecting) return;
      return this.write(
        async () => {
          const result = await post(path(this._id) + '/link', { orgId, teamId, version });
          check(
            club.validClub(result) &&
              result.id === this._id &&
              result.official?.teamId === teamId &&
              result.official.orgId === orgId,
          );
        },
        function () {
          return this.refresh();
        },
      );
    },
    async more() {
      const { linked, nextCursor } = this.data;
      if (!this.canAct() || !linked || !nextCursor) return;
      return this.write(
        () => registration.createRepository(linked.orgId).events(linked.teamId, nextCursor),
        function (result) {
          this.setData({
            items: registration.mergePage(this.data.items, eventRows(result.items)),
            nextCursor: result.nextCursor,
          });
        },
      );
    },
    open(e) {
      if (!this.canAct() || !this.data.linked) return;
      const eventId = e.currentTarget.dataset.id;
      if (this.data.items.some((x) => x.id === eventId && x.rosterAvailable)) {
        const { orgId, teamId } = this.data.linked;
        ui.open('roster-workbench', { orgId, teamId, eventId });
      }
    },
    registration(e) {
      if (!this.canAct() || !this.data.linked || this.data.selecting) return;
      const eventId = e.currentTarget.dataset.id;
      if (!this.data.items.some((x) => x.id === eventId && x.canRegister)) return;
      const { orgId, teamId } = this.data.linked;
      ui.open('registration-events', { orgId, teamId, eventId });
    },
    official() {
      if (this.canAct()) ui.open('teams');
    },
  }),
);
