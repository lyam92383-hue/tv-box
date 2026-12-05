/* TV Box — fait passer le navigateur pour une télé auprès de YouTube, pour obtenir l'interface TV (youtube.com/tv). */
(function () {
  const UA = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0.4183.93/6.5 TV Safari/537.36';
  const def = (k, v) => { try { Object.defineProperty(Navigator.prototype, k, { get: () => v, configurable: true }); } catch (e) {} };
  def('userAgent', UA);
  def('appVersion', UA.replace(/^Mozilla\//, ''));
  def('platform', 'Linux armv7l');
  def('userAgentData', undefined);
  def('maxTouchPoints', 0);
})();
