export var CATEGORIES = [
  { id: "power-of-sale", label: "Power of Sale", folder: "power-of-sale", sold: true, priceUnit: "sale" },
  { id: "estate", label: "Estate Sale", folder: "estate", sold: true, priceUnit: "sale" },
  { id: "regular", label: "Regular Sale", folder: "regular", sold: false, priceUnit: "sale" },
  { id: "lease", label: "Lease", folder: "lease", sold: false, priceUnit: "month" },
  { id: "pre-construction", label: "Pre-Construction", folder: "precon", sold: false, priceUnit: "sale", projects: true },
];

export var SALE_SPEC = {
  openToken: "3m+",
  openValue: 3000000,
  steps: [100000, 200000, 300000, 400000, 500000, 600000, 700000, 800000, 900000, 1000000, 1250000, 1500000, 2000000, 2500000, 3000000],
};

export var RENT_SPEC = {
  openToken: "10k+",
  openValue: 10000,
  steps: [1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 8000, 10000],
};

export function categoryById(id) {
  for (var i = 0; i < CATEGORIES.length; i++) {
    if (CATEGORIES[i].id === id) return CATEGORIES[i];
  }
  return null;
}

export function priceSpecFor(categoryId) {
  var category = categoryById(categoryId);
  return category && category.priceUnit === "month" ? RENT_SPEC : SALE_SPEC;
}

export function shardPlan(index, filters) {
  var rank = { Toronto: 0, Peel: 1, York: 2, Durham: 3, Halton: 4 };
  var cities = ((index && index.cities) || []).slice().sort(function (a, b) {
    return (b.count || 0) - (a.count || 0) || (rank[a.region] == null ? 9 : rank[a.region]) - (rank[b.region] == null ? 9 : rank[b.region]) || String(a.slug).localeCompare(String(b.slug));
  });
  var slugs = cities.map(function (city) { return city.slug; });
  if (filters && filters.cities && filters.cities.length) {
    slugs = cities.filter(function (city) { return filters.cities.indexOf(city.city) !== -1; }).map(function (city) { return city.slug; });
    return { slugs: slugs, eager: slugs.length };
  }
  if (filters && filters.region && filters.region !== "all") {
    slugs = cities.filter(function (city) { return city.region === filters.region; }).map(function (city) { return city.slug; });
  }
  return { slugs: slugs, eager: slugs.length ? 1 : 0 };
}
