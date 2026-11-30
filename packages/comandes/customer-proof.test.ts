// comandes's customer proofs against comandes's own vectors (comandes 1c59a49: packages/contract/test/customer-proof.test.ts
// and packages/client/test/customer-proof.test.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { customerProof, verifyCustomerProof } from './customer-proof.ts';

const KEY = 'cpr_0123456789abcdefghjkmnpqrstvwxyz';
const OTHER_KEY = 'cpr_zyxwvtsrqpnmkjhgfedcba9876543210';
const FIRST = { eventId: 'evt_01mawhdag10000000000000001', customerId: 'cus_01mawhdag12000000000000001' };
const SECOND = { eventId: 'evt_01mawhdag20000000000000002', customerId: 'cus_01mawhdag22000000000000002' };

const VECTORS = [
  { key: KEY, ...FIRST, proof: 'JQQzlrCbqG426jfYIugCbXZ80UmNcHx2SxZ6pcDbIx8' },
  { key: KEY, ...SECOND, proof: 'vvw6NzAI1CeCRZeOF4uZCO2gC8vNev2sWgx54zWlUvo' },
  { key: OTHER_KEY, ...FIRST, proof: 'ndMnUlalQOdzpFwOTYd5qSMJiz8leuEeyYE4izkhd0g' },
] as const;

describe('customer proofs', () => {
  it('sign and verify comandes’s vectors', async () => {
    for (const v of VECTORS) {
      assert.equal(await customerProof(v.key, v.eventId, v.customerId), v.proof);
      assert.equal(await verifyCustomerProof(v.key, v.eventId, v.customerId, v.proof), true);
    }
  });

  it('refuse another customer, another event, another key, and anything malformed', async () => {
    const [first] = VECTORS;
    const { proof } = first;
    assert.equal(await verifyCustomerProof(KEY, FIRST.eventId, SECOND.customerId, proof), false);
    assert.equal(await verifyCustomerProof(KEY, SECOND.eventId, FIRST.customerId, proof), false);
    assert.equal(await verifyCustomerProof(OTHER_KEY, FIRST.eventId, FIRST.customerId, proof), false);
    for (const bad of ['', 'not a proof', `${proof}=`, proof.slice(1), `${proof}A`, proof.toLowerCase(), `${proof.slice(0, 20)}/${proof.slice(21)}`, `${proof.slice(0, 42)}9`]) {
      assert.equal(await verifyCustomerProof(KEY, FIRST.eventId, FIRST.customerId, bad), false, bad);
    }
  });
});
