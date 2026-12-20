'use strict';

/**
 * Official websites used as "more details" links. Each URL was checked to respond
 * on 2026-12-20 (redirects replaced by their final address). Fund houses not listed
 * fall back to AMFI, the industry body, where any scheme can be looked up by code.
 */
const FUND_HOUSE_SITES = Object.freeze({
  '360 ONE Mutual Fund': 'https://www.360.one/asset/mutual-funds/home/',
  'Aditya Birla Sun Life Mutual Fund': 'https://mutualfund.adityabirlacapital.com/',
  'Angel One Mutual Fund': 'https://www.angelonemf.com/',
  'Axis Mutual Fund': 'https://www.axismf.com/',
  'Bajaj Finserv Mutual Fund': 'https://www.bajajamc.com/',
  'Bandhan Mutual Fund': 'https://bandhanmutual.com/',
  'Bank of India Mutual Fund': 'https://www.boimf.in/',
  'Baroda BNP Paribas Mutual Fund': 'https://www.barodabnpparibasmf.in/',
  'Canara Robeco Mutual Fund': 'https://www.canararobeco.com/',
  'Choice Mutual Fund': 'https://www.choicemf.com/',
  'DSP Mutual Fund': 'https://www.dspim.com/',
  'Edelweiss Mutual Fund': 'https://www.edelweissmf.com/',
  'Franklin Templeton Mutual Fund': 'https://www.franklintempletonindia.com/',
  'Groww Mutual Fund': 'https://www.growwmf.in/',
  'HDFC Mutual Fund': 'https://www.hdfcfund.com/',
  'HSBC Mutual Fund': 'https://www.assetmanagement.hsbc.co.in/en',
  'Helios Mutual Fund': 'https://www.heliosmf.in/',
  'ICICI Prudential Mutual Fund': 'https://www.icicipruamc.com/',
  'ITI Mutual Fund': 'https://www.itiamc.com/',
  'Invesco Mutual Fund': 'https://www.invescomutualfund.com/',
  'JM Financial Mutual Fund': 'https://www.jmfinancialmf.com/',
  'Jio BlackRock Mutual Fund': 'https://www.jioblackrockamc.com/',
  'Kotak Mahindra Mutual Fund': 'https://www.kotakmf.com/',
  'LIC Mutual Fund': 'https://www.licmf.com/',
  'Mahindra Manulife Mutual Fund': 'https://www.mahindramanulife.com/',
  'Mirae Asset Mutual Fund': 'https://www.miraeassetmf.co.in/',
  'Motilal Oswal Mutual Fund': 'https://www.motilaloswalmf.com/',
  'NJ Mutual Fund': 'https://www.njmutualfund.com/',
  'Navi Mutual Fund': 'https://navi.com/mutual-fund',
  'Nippon India Mutual Fund': 'https://mf.nipponindiaim.com/',
  'Old Bridge Mutual Fund': 'https://www.oldbridgemf.com/',
  'PGIM India Mutual Fund': 'https://www.pgimindia.com/mutual-funds',
  'PPFAS Mutual Fund': 'https://amc.ppfas.com/',
  'Quantum Mutual Fund': 'https://www.quantumamc.com/',
  'SBI Mutual Fund': 'https://www.sbimf.com/',
  'Samco Mutual Fund': 'https://www.samcomf.com/',
  'Shriram Mutual Fund': 'https://www.shriramamc.in/',
  'Sundaram Mutual Fund': 'https://www.sundarammutual.com/',
  'Tata Mutual Fund': 'https://www.tatamutualfund.com/',
  'Taurus Mutual Fund': 'https://www.taurusmutualfund.com/',
  'Trust Mutual Fund': 'https://www.trustmf.com/',
  'UTI Mutual Fund': 'https://www.utimf.com/',
  'Union Mutual Fund': 'https://www.unionmf.com/',
  'WhiteOak Capital Mutual Fund': 'https://mf.whiteoakamc.com/',
  'Zerodha CASE Mutual Fund': 'https://www.zerodhacasefunds.com/',
  'quant Mutual Fund': 'https://quantmutual.com/',
});

const SITES = Object.freeze({
  AMFI: 'https://www.amfiindia.com/',
  RBI_RETAIL_DIRECT: 'https://rbiretaildirect.org.in/',
  INDIA_POST: 'https://www.indiapost.gov.in/',
  NSI: 'https://www.nsiindia.gov.in/',
});

function fundLink(fundHouse, schemeCode) {
  const site = FUND_HOUSE_SITES[fundHouse];
  return site
    ? { label: `${fundHouse.replace(/ Mutual Fund$/, '')} website`, url: site }
    : { label: `AMFI (scheme code ${schemeCode})`, url: SITES.AMFI };
}

/** NSE quote page for an exchange-traded security (ETF, SGB). */
function nseQuoteLink(symbol) {
  return { label: 'NSE quote', url: `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(symbol)}` };
}

module.exports = { FUND_HOUSE_SITES, SITES, fundLink, nseQuoteLink };
