/**
 * Plano das parcelas novas de uma renegociação: o das parcelas renegociadas, quando todas
 * são do mesmo plano. Parcelas avulsas ou de planos diferentes geram parcelas sem plano.
 */
export function renegotiationPlanId(
  originals: readonly { planId?: string | null | undefined }[],
): string | undefined {
  const planIds = new Set(originals.map((item) => item.planId ?? null));
  const [planId] = planIds;
  return planIds.size === 1 && planId ? planId : undefined;
}
