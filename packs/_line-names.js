// Opt-in line icons: model id -> icon name, with per-pack overrides where one id means different things.
export const BY_MODEL = {
  sunrise: 'sunrise', dawn: 'sunrise', 'sunrise-ramp': 'sunrise', 'wake-ramp': 'sunrise', day: 'sun', midday: 'sun', afternoon: 'sun', awake: 'sun', morning: 'cloud-sun',
  sunset: 'sunset', dusk: 'sunset', evening: 'sunset', night: 'moon-star', moon: 'moon-star', 'wind-down': 'moon-star', storm: 'cloud-lightning', off: 'power', none: 'power', custom: 'sliders-horizontal',
  living: 'sofa', bedroom: 'bed', dark: 'lightbulb-off', random: 'dices', water: 'droplets', feed: 'paw-print', sleep: 'moon', eco: 'leaf', comfort: 'sofa', away: 'luggage', boost: 'flame',
  'solar-only': 'sun', cheap: 'coins', fast: 'zap', pause: 'pause', seedling: 'sprout', vegetative: 'leaf', flowering: 'flower', path: 'lamp-floor', party: 'party-popper', security: 'shield-check',
};
export const BY_PACK = {
  'light-scenes': { evening: 'lamp-desk', moonlight: 'sparkles' },
  'screen-filter': { soft: 'sun-dim', deep: 'moon-star', cinema: 'clapperboard' },
  blinds: { open: 'panel-top-open', half: 'panel-top-close', closed: 'blinds', tilt: 'blinds', 'sun-shade': 'glasses' },
  'office-hours': { open: 'store', closed: 'lock', lunch: 'utensils', focus: 'headphones', 'on-call': 'phone-call' },
  thermostat: { manual: 'thermometer' },
  'water-heater': { comfort: 'shower-head', 'anti-legionella': 'virus' },
  ventilation: { low: 'fan', normal: 'wind', boost: 'tornado', 'night-cool': 'snowflake' },
  'pool-pump': { low: 'moon', normal: 'waves', boost: 'chevrons-up' },
};
