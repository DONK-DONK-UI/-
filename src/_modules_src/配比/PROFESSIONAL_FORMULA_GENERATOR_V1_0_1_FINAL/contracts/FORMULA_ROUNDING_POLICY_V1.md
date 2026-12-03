# Formula Rounding Policy V1

Internal arithmetic uses Python `Decimal` with 40-digit context precision.
Display precision is four decimal places. Largest-remainder apportionment
assigns exactly 1,000,000 units of 0.0001%, with material ID as deterministic
tie-break. Therefore displayed totals equal exactly `100.0000%`.

After rounding, the numeric validator rechecks every hard bound, hard ratio,
ratio range, membership rule and total before candidate status is assigned.
