// A setting for the ads manager's tests with every switch on and something in every place.
import { adsDefaults, PAGE_KINDS } from '../../../src/lib/ads-config.mjs';

export const KEY = '0123456789abcdef0123456789abcdef';
export const HOST = 'www.highperformanceformat.com';
export const AB = (w = 300, h = 250, host = HOST) => ({ network: 'adsterra', format: 'banner', key: KEY, host, width: w, height: h });
export const AN = { network: 'adsterra', format: 'native', key: KEY, host: 'native.example.com' };
export const CB = (w = 300, h = 250) => ({ network: 'adcash', format: 'banner', zone: '1234567', width: w, height: h });
export const POP = { network: 'adsterra', format: 'popunder', host: 'pop.example.com', path: `ab/cd/ef/${KEY}.js` };
export const BAR = { network: 'adsterra', format: 'socialbar', host: 'bar.example.com', path: `ab/cd/ef/${KEY}.js` };
export const TAG = { network: 'adcash', format: 'autotag', zone: 'abc1defg23' };

// every switch on and something in every place
export function fullSetting() {
  const d = adsDefaults();
  d.on = true;
  for (const k of PAGE_KINDS) d.pages[k] = true;
  d.units.postTop = { phone: AB(320, 50), desktop: AB(728, 90) };
  d.units.postText = { phone: AB(300, 250), desktop: CB(300, 250) };
  d.units.postEnd = { phone: AN, desktop: AN };
  d.units.postSide = { phone: null, desktop: AB(160, 600) };
  d.units.homeTop = { phone: AB(320, 50), desktop: AB(728, 90) };
  d.units.homeMid = { phone: AB(300, 250), desktop: AB(728, 90) };
  d.units.listTop = { phone: AB(320, 50), desktop: AB(728, 90) };
  d.units.listEnd = { phone: CB(300, 250), desktop: AB(728, 90) };
  d.units.pageEnd = { phone: AB(300, 250), desktop: AB(300, 250) };
  d.units.legalEnd = { phone: AB(300, 250), desktop: AB(300, 250) };
  d.auto = { socialBar: { on: true, tag: BAR }, popunder: { on: true, tag: POP }, autotag: { on: true, tag: TAG } };
  return d;
}
