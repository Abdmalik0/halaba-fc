-- HALABA City FC: Clear test membership, shop order, and donation records
-- Preserves shop products, matches, standings, news, squad, staff, sponsors, settings, and sales credentials.

DELETE FROM sales_notification_acks;
DELETE FROM donation_certificates;
DELETE FROM payment_transactions WHERE payment_type IN ('MEMBERSHIP', 'SHOP_ORDER', 'DONATION');
