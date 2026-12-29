-- The page of a payment finds it by the hash of the secret in its address.
CREATE UNIQUE INDEX "Payment_businessId_tokenHash_key" ON "Payment"("businessId", "tokenHash");
