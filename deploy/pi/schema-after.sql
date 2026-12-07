-- These are public reference values from the original setup guide.
INSERT INTO public.account_types (id, name, category) VALUES
    ('on_budget', 'On-Budget (Main Currency)', 'on_budget'),
    ('off_budget', 'Off-Budget (Main Currency)', 'off_budget_main_currency'),
    ('stocks', 'Stocks and ETFs', 'stocks'),
    ('crypto', 'Crypto', 'crypto'),
    ('commodities', 'Commodities', 'commodities'),
    ('real_estate', 'Real Estate', 'real_estate'),
    ('forex', 'Forex', 'forex'),
    ('other', 'Other Assets', 'other');

INSERT INTO public.currencies (code, name, symbol, decimal_places) VALUES
    ('USD', 'US Dollar', '$', 2),
    ('EUR', 'Euro', '€', 2),
    ('GBP', 'British Pound', '£', 2),
    ('JPY', 'Japanese Yen', '¥', 0),
    ('CAD', 'Canadian Dollar', 'C$', 2),
    ('AUD', 'Australian Dollar', 'A$', 2),
    ('CHF', 'Swiss Franc', 'CHF', 2),
    ('BTC', 'Bitcoin', '₿', 8),
    ('ETH', 'Ethereum', 'Ξ', 8);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
    ON public.account_types, public.currencies FROM anon, authenticated;

CREATE TRIGGER finzen_create_user_profile
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO finzen_local.bootstrap (name) VALUES ('finzen-app-v1');
NOTIFY pgrst, 'reload schema';
