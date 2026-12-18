/* Chainwave API transport: Fabric calculations remain server-side. */
window.chainwaveApi = Object.freeze({
  async getOverviewKpi() {
    const response = await fetch('/api/overview/kpi', {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }
});
