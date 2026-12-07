-- Migration: Add new achievements
-- This adds 42 new achievements to complement the existing 8

INSERT INTO public.achievements (name, description, icon, category, criteria, percentage_unlocked) VALUES
-- Tutorial/Getting Started
('First Sprout', 'Reach positive net worth', '🌱', 'milestones', '{"type": "net_worth_amount", "amount": 1}', 0),
('Weekend Warrior', 'Log transactions for 3 consecutive days', '🌤️', 'habits', '{"type": "streak", "days": 3}', 0),
('Breaking Even', 'Keep inflows equal to expenses', '💸', 'cashflow', '{"type": "cashflow_ratio", "ratio": 1.0}', 0),

-- Streaks
('Full Week', 'Log transactions for 7 consecutive days', '📅', 'habits', '{"type": "streak", "days": 7}', 0),
('Three Weeks Strong', 'Log transactions for 21 consecutive days', '⚡', 'habits', '{"type": "streak", "days": 21}', 0),
('Full Month', 'Log transactions for 30 consecutive days', '📆', 'habits', '{"type": "streak", "days": 30}', 0),
('Two Month Grind', 'Log transactions for 60 consecutive days', '💪', 'habits', '{"type": "streak", "days": 60}', 0),
('Century Streak', 'Log transactions for 100 consecutive days', '🏅', 'habits', '{"type": "streak", "days": 100}', 0),
('Half Year Hero', 'Log transactions for 180 consecutive days', '🎖️', 'habits', '{"type": "streak", "days": 180}', 0),
('Year-Long Legend', 'Log transactions for 365 consecutive days', '👑', 'habits', '{"type": "streak", "days": 365}', 0),

-- Transaction counts (NEW TYPE)
('Century', 'Log 100 total transactions', '💯', 'engagement', '{"type": "transaction_count", "count": 100}', 0),
('Five Hundred Club', 'Log 500 total transactions', '🎖️', 'engagement', '{"type": "transaction_count", "count": 500}', 0),
('Thousand Tracker', 'Log 1,000 total transactions', '👑', 'engagement', '{"type": "transaction_count", "count": 1000}', 0),
('Five Thousand Strong', 'Log 5,000 total transactions', '📊', 'engagement', '{"type": "transaction_count", "count": 5000}', 0),

-- Net worth milestones
('Five Figures', 'Reach $10,000 net worth', '🎯', 'milestones', '{"type": "net_worth_amount", "amount": 10000}', 0),
('Quarter Million', 'Reach $250,000 net worth', '🏠', 'milestones', '{"type": "net_worth_amount", "amount": 250000}', 0),
('Double Comma Club', 'Reach $2,000,000 net worth', '🏆', 'milestones', '{"type": "net_worth_amount", "amount": 2000000}', 0),
('Pentamillionaire', 'Reach $5,000,000 net worth', '🌟', 'milestones', '{"type": "net_worth_amount", "amount": 5000000}', 0),
('Decamillionaire', 'Reach $10,000,000 net worth', '💫', 'milestones', '{"type": "net_worth_amount", "amount": 10000000}', 0),

-- Investment allocation
('Dipping Your Toes', 'Allocate 10% of net worth to investments', '🌊', 'portfolio', '{"type": "investment_allocation", "percentage": 0.10}', 0),
('Quarter Invested', 'Allocate 25% of net worth to investments', '📈', 'portfolio', '{"type": "investment_allocation", "percentage": 0.25}', 0),
('Heavy Investor', 'Allocate 75% of net worth to investments', '🏋️', 'portfolio', '{"type": "investment_allocation", "percentage": 0.75}', 0),
('All In', 'Allocate 90% of net worth to investments', '🎰', 'portfolio', '{"type": "investment_allocation", "percentage": 0.90}', 0),

-- Portfolio returns (NEW TYPE with min days requirement)
('In the Green', 'Achieve positive investment returns (90+ days)', '💹', 'portfolio', '{"type": "portfolio_returns", "threshold_pct": 0, "min_days_invested": 90}', 0),
('Single Digit Win', 'Achieve 5%+ investment returns (90+ days)', '🎯', 'portfolio', '{"type": "portfolio_returns", "threshold_pct": 5, "min_days_invested": 90}', 0),
('Double Digits', 'Achieve 10%+ investment returns (180+ days)', '🚀', 'portfolio', '{"type": "portfolio_returns", "threshold_pct": 10, "min_days_invested": 180}', 0),
('Twenty Percent Club', 'Achieve 20%+ investment returns (180+ days)', '💎', 'portfolio', '{"type": "portfolio_returns", "threshold_pct": 20, "min_days_invested": 180}', 0),
('Half Double', 'Achieve 50%+ investment returns (365+ days)', '🏆', 'portfolio', '{"type": "portfolio_returns", "threshold_pct": 50, "min_days_invested": 365}', 0),
('Doubled Up', 'Achieve 100%+ investment returns (365+ days)', '🎰', 'portfolio', '{"type": "portfolio_returns", "threshold_pct": 100, "min_days_invested": 365}', 0),

-- Asset diversity (NEW TYPE)
('Asset Class Collector', 'Own investments in 3+ asset classes', '🎭', 'portfolio', '{"type": "asset_class_count", "count": 3}', 0),
('Global Investor', 'Own investments in all 4 asset classes', '🌐', 'portfolio', '{"type": "asset_class_count", "count": 4}', 0),

-- Activity (NEW TYPE)
('Busy Day', 'Log 5+ transactions in a single day', '🔥', 'engagement', '{"type": "busy_day", "count": 5}', 0),
('Transaction Frenzy', 'Log 10+ transactions in a single day', '📋', 'engagement', '{"type": "busy_day", "count": 10}', 0),
('Busy Month', 'Log 50+ transactions in a single month', '🎯', 'engagement', '{"type": "busy_month", "count": 50}', 0),
('Power User Month', 'Log 100+ transactions in a single month', '📊', 'engagement', '{"type": "busy_month", "count": 100}', 0),

-- Monthly growth (NEW TYPE)
('Growth Spurt', 'Grow net worth by $1,000+ in a month', '🌟', 'milestones', '{"type": "net_worth_growth_month", "amount": 1000}', 0),
('Rocket Month', 'Grow net worth by $10,000+ in a month', '🚀', 'milestones', '{"type": "net_worth_growth_month", "amount": 10000}', 0),
('Mega Month', 'Grow net worth by $50,000+ in a month', '💸', 'milestones', '{"type": "net_worth_growth_month", "amount": 50000}', 0),
('Monster Month', 'Grow net worth by $100,000+ in a month', '👑', 'milestones', '{"type": "net_worth_growth_month", "amount": 100000}', 0),

-- Cashflow
('Cash Positive', 'Keep inflows 25% above expenses', '💰', 'cashflow', '{"type": "cashflow_ratio", "ratio": 1.25}', 0),
('Savings Machine', 'Keep inflows 50% above expenses', '🏦', 'cashflow', '{"type": "cashflow_ratio", "ratio": 1.50}', 0),
('Double Up', 'Keep inflows 2x expenses', '🎯', 'cashflow', '{"type": "cashflow_ratio", "ratio": 2.0}', 0),
('Triple Threat', 'Keep inflows 3x expenses', '🚀', 'cashflow', '{"type": "cashflow_ratio", "ratio": 3.0}', 0),

-- Net worth growth streaks
('Liftoff', 'Grow net worth for 1 month', '🚀', 'growth', '{"type": "net_worth_streak", "months": 1}', 0),
('Riding the Wave', 'Grow net worth for 6 consecutive months', '🌊', 'growth', '{"type": "net_worth_streak", "months": 6}', 0),
('Year of Growth', 'Grow net worth for 12 consecutive months', '📊', 'growth', '{"type": "net_worth_streak", "months": 12}', 0),
('Unstoppable', 'Grow net worth for 24 consecutive months', '🏔️', 'growth', '{"type": "net_worth_streak", "months": 24}', 0),

-- Setup
('Multi-Account', 'Create 5 accounts', '🏦', 'setup', '{"type": "setup", "accounts": 5, "categories": 0}', 0),
('Category Starter', 'Create 10 budget categories', '📋', 'setup', '{"type": "setup", "accounts": 0, "categories": 10}', 0),
('Financial Empire', 'Create 10+ accounts', '🏢', 'setup', '{"type": "setup", "accounts": 10, "categories": 0}', 0);
