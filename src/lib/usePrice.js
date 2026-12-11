import { useAccount } from '../account';
import { PLAN_BY_ID } from '../data/content';
import { money } from './format';
import { priceWithFee } from './pricing';

/** Prices as the buyer pays them: with the service fee, unless the membership waives it. */
export function usePrice() {
  const member = PLAN_BY_ID[useAccount((s) => s.plan)];
  return {
    member,
    /** Formatted final price of one ticket of face value `value`. */
    price: (value) => money(priceWithFee(value, member)),
    note: member?.noFee ? 'sem taxa para sócio' : 'com taxa',
  };
}
