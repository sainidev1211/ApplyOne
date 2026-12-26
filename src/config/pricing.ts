// Public preview pricing. Billing/entitlement activation is a separate deployment decision.
export const previewTiers = [
  {
    id: "professional",
    name: "Professional",
    monthlyPrice: 299,
    dayPrice: 12,
    dayAttempts: 2,
    dailyMatches: 10,
    monthlyApplications: 60,
    description: "A focused start for students and freshers.",
  },
  {
    id: "premium",
    name: "Premium",
    monthlyPrice: 399,
    dayPrice: 16,
    dayAttempts: 3,
    dailyMatches: 15,
    monthlyApplications: 100,
    description: "For a more active, structured application search.",
  },
  {
    id: "elite",
    name: "Elite",
    monthlyPrice: 499,
    dayPrice: 20,
    dayAttempts: 5,
    dailyMatches: 25,
    monthlyApplications: 150,
    description:
      "For the widest matching and application attempt allowance.",
  },
] as const;
export const dailyCost = (monthlyPrice: number) =>
  (monthlyPrice / 30).toFixed(2);
export const commonFeatures = [
  "Private candidate workspace",
  "Saved resume and ATS guidance",
  "Official employer listings and manual apply",
  "Saved jobs and personal follow-up tracking",
  "Verified receipt and application history",
  "Optional private Drive archive (when configured)",
];
