// Where and on what a booking was made, for the Operator Portal.
// Device comes from the browser's user-agent; region from Vercel's location headers.
// We never store the IP address.

export function describeDevice(ua = '') {
  const s = String(ua);
  if (!s) return null;
  const device =
    /iPad/.test(s) ? 'iPad'
    : /iPhone/.test(s) ? 'iPhone'
    : /Android/.test(s) ? (/Mobile/.test(s) ? 'Android phone' : 'Android tablet')
    : /Macintosh|Mac OS X/.test(s) ? 'Mac'
    : /Windows/.test(s) ? 'Windows PC'
    : /CrOS/.test(s) ? 'Chromebook'
    : /Linux/.test(s) ? 'Linux PC'
    : 'Other device';
  const browser =
    /Edg\//.test(s) ? 'Edge'
    : /SamsungBrowser/.test(s) ? 'Samsung Internet'
    : /OPR\//.test(s) ? 'Opera'
    : /FBAN|FBAV|Instagram/.test(s) ? 'Facebook/Instagram app'
    : /CriOS|Chrome\//.test(s) ? 'Chrome'
    : /FxiOS|Firefox\//.test(s) ? 'Firefox'
    : /Safari\//.test(s) ? 'Safari'
    : null;
  return browser ? `${device} • ${browser}` : device;
}

const decode = (v) => {
  try {
    return v ? decodeURIComponent(v) : '';
  } catch {
    return v || '';
  }
};

export function describeLocation(headers) {
  const city = decode(headers.get('x-vercel-ip-city'));
  const region = decode(headers.get('x-vercel-ip-country-region'));
  const country = decode(headers.get('x-vercel-ip-country'));
  // Puerto Rico shows up as country "PR"; US visitors as "Orlando, FL, US"
  const parts = [city, country === 'PR' ? '' : region, country].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}
