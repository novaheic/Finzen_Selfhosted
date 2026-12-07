-- Migration: Add monthly portfolio P/L tracking and achievements
-- This adds fields to track monthly portfolio P/L and 6 new achievements

-- Add fields to user_stats for monthly portfolio P/L tracking
ALTER TABLE public.user_stats
ADD COLUMN IF NOT EXISTS max_monthly_portfolio_pnl DECIMAL DEFAULT 0,
ADD COLUMN IF NOT EXISTS max_monthly_portfolio_pnl_month TEXT, -- 'YYYY-MM' format
ADD COLUMN IF NOT EXISTS min_monthly_portfolio_pnl DECIMAL DEFAULT 0,
ADD COLUMN IF NOT EXISTS min_monthly_portfolio_pnl_month TEXT; -- 'YYYY-MM' format

-- Add achievements for monthly portfolio P/L
INSERT INTO public.achievements (name, description, icon, category, criteria, percentage_unlocked) VALUES
-- Positive monthly P/L
('Green Month', 'Achieve $500+ portfolio P/L in a month', '💚', 'portfolio', '{"type": "monthly_portfolio_pnl", "amount": 500}', 0),
('Thousand Dollar Month', 'Achieve $1,000+ portfolio P/L in a month', '💵', 'portfolio', '{"type": "monthly_portfolio_pnl", "amount": 1000}', 0),
('Ten Grand Month', 'Achieve $10,000+ portfolio P/L in a month', '💰', 'portfolio', '{"type": "monthly_portfolio_pnl", "amount": 10000}', 0),
-- Negative monthly P/L (losses)
('Red Month', 'Experience -$500 portfolio P/L in a month', '🔴', 'portfolio', '{"type": "monthly_portfolio_pnl_loss", "amount": -500}', 0),
('Thousand Dollar Loss', 'Experience -$1,000 portfolio P/L in a month', '📉', 'portfolio', '{"type": "monthly_portfolio_pnl_loss", "amount": -1000}', 0),
('Ten Grand Loss', 'Experience -$10,000 portfolio P/L in a month', '💸', 'portfolio', '{"type": "monthly_portfolio_pnl_loss", "amount": -10000}', 0);

