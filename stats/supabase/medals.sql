-- James Games medals: badges for every game with family-account stats, shown in the medal case on the
-- Leaderboard page (stats/). A medal is earned when a number on that game's public *_leaderboard()
-- (wins, games, Yanivs called, flags captured…) reaches the medal's `min`.
--
-- Medals are awarded by the database itself, right when a game's result is saved (a trigger on each
-- game's results table), so the date earned is real and no game needs code for it. The Leaderboard
-- page also checks the signed-in player's medals when it opens, in case a trigger was missing.
--
-- Needs pinochle/supabase/pinochle.sql (the family accounts). Run this whole file once:
-- Supabase → SQL Editor → New query → paste → Run. Safe to run again, and run it again after adding
-- a new game's SQL (or new medals below) so the new game gets its trigger.
-- Medals already earned when this first runs are dated that day and marked `early` ("earned by").

-- ---------------------------------------------------------------- tables
create table if not exists public.jg_medal_defs (
  id text primary key,          -- '<game>.<field>.<min>', e.g. 'yaniv.wins.10'
  game text not null,           -- the game's key on the Leaderboard page (stats/index.html GAMES)
  fn text not null,             -- that game's leaderboard function
  field text not null,          -- the number on the leaderboard row
  min numeric not null,         -- earned when field >= min
  name text not null,
  ico text not null,            -- an emoji
  need text not null,           -- how to earn it, in kid words
  tier int not null default 1,  -- 1 bronze, 2 silver, 3 gold, 4 diamond
  sort int not null default 0
);
create table if not exists public.jg_medals (
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  medal text not null references public.jg_medal_defs (id) on delete cascade,
  earned_at timestamptz not null default now(),
  early boolean not null default false, -- already earned when medals were switched on (date is "by")
  primary key (player_id, medal)
);
alter table public.jg_medal_defs enable row level security;
alter table public.jg_medals enable row level security;
drop policy if exists jg_read on public.jg_medal_defs;
drop policy if exists jg_read on public.jg_medals;
create policy jg_read on public.jg_medal_defs for select using (true);
create policy jg_read on public.jg_medals for select using (true);

-- ---------------------------------------------------------------- the medals
-- Every game gets the same win and games-played medals, plus a few of its own. Sudogku's are the
-- badges from its Dog Path (dogdoku/engine.js BADGES), with the same names.
with games (game, fn, title) as (values
  ('casino', 'casino_leaderboard', 'Casino'), ('chinesepatience', 'chinese_patience_leaderboard', 'Chinese Patience'),
  ('pinochle', 'pinochle_leaderboard', 'Pinochle'), ('yaniv', 'yaniv_leaderboard', 'Yaniv'),
  ('ctf', 'capture_the_flag_leaderboard', 'Capture the Flag'), ('familygame', 'family_game_leaderboard', 'the Family Game'),
  ('letterlists', 'letter_lists_leaderboard', 'Letter Lists'), ('gemhunt', 'gem_hunt_leaderboard', 'Gem Hunt'), ('mindmatch', 'mind_match_leaderboard', 'Mind Match'),
  ('tiletycoon', 'tiletycoon_leaderboard', 'Tile Tycoon'), ('drawguess', 'draw_guess_leaderboard', 'Draw & Guess'),
  ('twotruths', 'two_truths_leaderboard', 'Two Truths'), ('islandbuilders', 'island_builders_leaderboard', 'Island Builders'),
  ('bingo', 'bingo_leaderboard', 'Bingo'), ('mindmeter', 'mind_meter_leaderboard', 'Mind Meter'), ('echocave', 'echo_cave_leaderboard', 'Echo Cave'),
  ('germpatrol', 'germ_patrol_leaderboard', 'Germ Patrol'), ('letterdash', 'letter_dash_leaderboard', 'Letter Dash'),
  ('doodletelephone', 'doodle_telephone_leaderboard', 'Doodle Telephone'),
  ('wordgarden', 'word_garden_leaderboard', 'Word Garden'), ('wordshake', 'word_shake_leaderboard', 'Word Shake'),
  ('dogdokurace', 'dogdoku_race_leaderboard', 'Sudogku Race'), ('bonusroundrace', 'bonus_round_race_leaderboard', 'Bonus Round Race'),
  ('cryptogramsrace', 'cryptograms_race_leaderboard', 'Cryptogram Race'), ('calcquestrace', 'calc_quest_race_leaderboard', 'Calc Quest Race'), ('brainwager', 'brain_wager_leaderboard', 'Brain Wager'),
  ('ifyouwere', 'if_you_were_leaderboard', 'If You Were…'), ('filltheblank', 'fill_the_blank_leaderboard', 'Fill the Blank'), ('secretagents', 'secret_agents_leaderboard', 'Secret Agents'),
  ('spades', 'spades_leaderboard', 'Spades'), ('hearts', 'hearts_leaderboard', 'Hearts')),
common (field, min, name, ico, need, tier, sort) as (values
  ('wins', 1, 'First Win', '🏆', 'Win a game of %s', 1, 1),
  ('wins', 5, 'High Five', '🖐️', 'Win 5 games of %s', 1, 2),
  ('wins', 10, 'Perfect Ten', '🔟', 'Win 10 games of %s', 2, 3),
  ('wins', 25, 'Champion', '👑', 'Win 25 games of %s', 3, 4),
  ('wins', 50, 'Grand Champion', '💎', 'Win 50 games of %s', 4, 5),
  ('games', 10, 'Regular', '🎟️', 'Play 10 games of %s', 1, 10),
  ('games', 50, 'Super Fan', '📣', 'Play 50 games of %s', 2, 11),
  ('games', 100, 'Hall of Fame', '🏛️', 'Play 100 games of %s', 3, 12)),
special (game, field, min, name, ico, need, tier, sort) as (values
  -- Letter Dash (letter-dash/supabase/letter_dash.sql): letters tapped, rounds won, best solo score
  ('letterdash', 'letters', 100, 'Letter Tapper', '🔤', 'Tap 100 letters in Letter Dash', 1, 20),
  ('letterdash', 'letters', 500, 'Word Racer', '⚡', 'Tap 500 letters in Letter Dash', 2, 21),
  ('letterdash', 'letters', 2000, 'Alphabet Ace', '🅰️', 'Tap 2,000 letters in Letter Dash', 3, 22),
  ('letterdash', 'rounds', 10, 'Last One Standing', '⭐', 'Win 10 rounds of Letter Dash', 1, 23),
  ('letterdash', 'rounds', 50, 'Round Ruler', '🌟', 'Win 50 rounds of Letter Dash', 3, 24),
  ('letterdash', 'bestSolo', 20, 'Full Wheel', '🎡', 'Use every letter on the wheel playing alone', 2, 25),
  ('letterdash', 'bestSolo', 40, 'Double Dash', '🚀', 'Get 40 letters in one solo game', 4, 26),
  ('casino', 'spades', 25, 'Spade Collector', '♠️', 'Take 25 spades', 1, 20),
  ('casino', 'spades', 100, 'Spade Master', '♠️', 'Take 100 spades', 3, 21),
  ('casino', 'builds', 10, 'Builder', '🧱', 'Make 10 builds', 1, 22),
  ('casino', 'builds', 50, 'Master Builder', '🏗️', 'Make 50 builds', 3, 23),
  ('chinesepatience', 'loaded', 25, 'Gift Giver', '🎁', 'Load 25 cards onto other players', 1, 20),
  ('chinesepatience', 'loaded', 100, 'Generous Dragon', '🐉', 'Load 100 cards onto other players', 3, 21),
  ('pinochle', 'bestBid', 250, 'Big Bidder', '🔨', 'Make a bid of 250 or more', 2, 20),
  ('pinochle', 'bestBid', 300, 'High Roller', '🎰', 'Make a bid of 300 or more', 3, 21),
  ('pinochle', 'bidsMade', 10, 'Promise Keeper', '🤝', 'Make 10 of your bids', 1, 22),
  ('pinochle', 'bidsMade', 50, 'Bid Boss', '💼', 'Make 50 of your bids', 3, 23),
  ('yaniv', 'yanivs', 5, 'Yaniv!', '📣', 'Call Yaniv 5 times', 1, 20),
  ('yaniv', 'yanivs', 25, 'Yaniv Master', '📢', 'Call Yaniv 25 times', 3, 21),
  ('yaniv', 'assafs', 5, 'Caught!', '🫵', 'Get caught by an Assaf 5 times (oops!)', 1, 22),
  ('ctf', 'flags', 1, 'Flag Grabber', '🚩', 'Capture a flag', 1, 20),
  ('ctf', 'flags', 10, 'Flag Hunter', '🏁', 'Capture 10 flags', 2, 21),
  ('ctf', 'knockouts', 50, 'Warrior', '⚔️', 'Knock out 50 pieces', 1, 22),
  ('ctf', 'knockouts', 200, 'Conqueror', '🛡️', 'Knock out 200 pieces', 3, 23),
  ('familygame', 'votes', 25, 'Crowd Pleaser', '👍', 'Get 25 votes for your answers', 1, 20),
  ('familygame', 'votes', 100, 'Fan Favorite', '🌟', 'Get 100 votes for your answers', 3, 21),
  ('familygame', 'best', 5, 'Best Answer', '👑', 'Have the best answer 5 times', 2, 22),
  ('mindmeter', 'bullseyes', 5, 'Bullseye!', '🎯', 'Hit 5 bullseyes', 1, 20),
  ('mindmeter', 'bullseyes', 25, 'Sharpshooter', '🏹', 'Hit 25 bullseyes', 3, 21),
  ('mindmeter', 'cluePoints', 25, 'Clue Crafter', '💡', 'Get 25 points from your clues', 1, 22),
  ('mindmeter', 'cluePoints', 100, 'Clue Wizard', '🧙', 'Get 100 points from your clues', 3, 23),
  -- Echo Cave: words found as the explorer, and words your clues helped find
  ('echocave', 'found', 5, 'Cave Explorer', '🔦', 'Find 5 words as the explorer', 1, 20),
  ('echocave', 'found', 30, 'Bat Senses', '🦇', 'Find 30 words as the explorer', 3, 21),
  ('echocave', 'helped', 20, 'Clear Voice', '📣', 'Help find 20 words with your clues', 1, 22),
  ('echocave', 'helped', 100, 'Guiding Light', '🏮', 'Help find 100 words with your clues', 3, 23),
  -- If You Were…: popular picks, 🔮 mind reads, and knowing yourself
  ('ifyouwere', 'matches', 25, 'Crowd Pleaser', '👥', 'Pick the most popular answer 25 times in If You Were…', 1, 20),
  ('ifyouwere', 'matches', 150, 'In Tune', '🎶', 'Pick the most popular answer 150 times in If You Were…', 3, 21),
  ('ifyouwere', 'reads', 10, 'Mind Reader', '🔮', 'Pick what someone picked for themselves 10 times', 1, 22),
  ('ifyouwere', 'reads', 75, 'Best Friend Forever', '💞', 'Pick what someone picked for themselves 75 times', 3, 23),
  ('ifyouwere', 'knewSelf', 10, 'Know Yourself', '🪞', 'Pick the most popular answer about yourself 10 times', 2, 24),
  -- Secret Agents: agents found by guessing, agents found from your clues, and winning together
  ('secretagents', 'found', 25, 'Agent Finder', '🔎', 'Find 25 agents in Secret Agents', 1, 20),
  ('secretagents', 'found', 150, 'Super Sleuth', '🕵️', 'Find 150 agents in Secret Agents', 3, 21),
  ('secretagents', 'clueAgents', 50, 'Clue Master', '💬', 'Have 50 agents found from your clues in Secret Agents', 2, 22),
  ('secretagents', 'coopWins', 1, 'Top Team', '🤝', 'Win a game of Secret Agents together', 1, 23),
  -- Fill the Blank: matching exactly one player, and matching at all
  ('filltheblank', 'twins', 10, 'Word Twins', '👯', 'Match exactly one other player 10 times in Fill the Blank', 1, 20),
  ('filltheblank', 'twins', 75, 'Same Brain', '🧠', 'Match exactly one other player 75 times in Fill the Blank', 3, 21),
  ('filltheblank', 'matches', 50, 'Great Minds', '💡', 'Match other players’ words 50 times in Fill the Blank', 2, 22),
  ('letterlists', 'answers', 100, 'Word Finder', '📝', 'Write 100 good answers', 1, 20),
  ('letterlists', 'answers', 500, 'Walking Dictionary', '📚', 'Write 500 good answers', 3, 21),
  ('letterlists', 'unique', 25, 'Original Thinker', '✨', 'Write 25 answers nobody else had', 1, 22),
  ('letterlists', 'unique', 100, 'One of a Kind', '🦄', 'Write 100 answers nobody else had', 3, 23),
  ('gemhunt', 'gems', 10, 'Gem Finder', '💎', 'Find 10 gems (or better)', 1, 20),
  ('gemhunt', 'gems', 100, 'Jeweler', '💍', 'Find 100 gems (or better)', 3, 21),
  ('gemhunt', 'treasures', 1, 'Treasure!', '👑', 'Find a treasure', 1, 22),
  ('gemhunt', 'treasures', 25, 'Treasure Hunter', '🏴‍☠️', 'Find 25 treasures', 3, 23),
  ('gemhunt', 'bestScore', 40, 'Rare Mind', '🧠', 'Score 40 or more in one game', 2, 24),
  ('mindmatch', 'matches', 50, 'Mind Reader', '🧠', 'Match 50 pictures', 1, 20),
  ('mindmatch', 'matches', 250, 'Telepath', '🔮', 'Match 250 pictures', 3, 21),
  ('mindmatch', 'perfect', 1, 'Perfect Match', '💯', 'Have a perfect round', 2, 22),
  ('tiletycoon', 'bestCash', 75000, 'Rich', '💰', 'Finish with $75,000', 1, 20),
  ('tiletycoon', 'bestCash', 150000, 'Tycoon', '🤑', 'Finish with $150,000', 3, 21),
  ('tiletycoon', 'mergers', 10, 'Deal Maker', '🤝', 'Make 10 mergers', 1, 22),
  ('tiletycoon', 'mergers', 50, 'Merger Mogul', '🏢', 'Make 50 mergers', 3, 23),
  ('drawguess', 'got', 25, 'Sharp Eye', '🕵️', 'Guess 25 words', 1, 20),
  ('drawguess', 'got', 100, 'Super Guesser', '🔍', 'Guess 100 words', 3, 21),
  ('drawguess', 'drawGot', 25, 'Artist', '🖍️', 'Have 25 drawings guessed', 1, 22),
  ('drawguess', 'drawGot', 100, 'Picasso', '🎨', 'Have 100 drawings guessed', 3, 23),
  ('twotruths', 'fooled', 10, 'Sneaky', '🤫', 'Fool 10 people with your lie', 1, 20),
  ('twotruths', 'fooled', 50, 'Master Fibber', '🤥', 'Fool 50 people with your lie', 3, 21),
  ('twotruths', 'right', 10, 'Lie Detector', '🕵️', 'Find 10 lies', 1, 22),
  ('twotruths', 'right', 50, 'Truth Seeker', '🔎', 'Find 50 lies', 3, 23),
  ('islandbuilders', 'castles', 10, 'Castle Builder', '🏰', 'Build 10 castles', 1, 20),
  ('islandbuilders', 'castles', 50, 'King of the Castle', '🤴', 'Build 50 castles', 3, 21),
  ('islandbuilders', 'longest', 5, 'Road Runner', '🛤️', 'Have the Longest Road in 5 games', 2, 22),
  ('islandbuilders', 'rangers', 10, 'Raccoon Chaser', '🦝', 'Play 10 Rangers', 1, 23),
  ('bingo', 'bingos', 10, 'Bingo Buff', '🎉', 'Get 10 bingos (any place)', 1, 20),
  ('bingo', 'bingos', 50, 'Bingo Legend', '🌟', 'Get 50 bingos (any place)', 3, 21),
  ('bingo', 'blackouts', 1, 'Blackout!', '⬛', 'Win a place in a Blackout round', 2, 22),
  ('bingo', 'blackouts', 10, 'Lights Out', '🌑', 'Win a place in 10 Blackout rounds', 3, 23),
  ('germpatrol', 'cures', 5, 'Cure Finder', '💊', 'Find 5 cures', 1, 20),
  ('germpatrol', 'cures', 25, 'Super Scientist', '🧪', 'Find 25 cures', 3, 21),
  ('germpatrol', 'cleaned', 100, 'Germ Buster', '🧽', 'Clean 100 germs', 1, 22),
  ('germpatrol', 'cleaned', 500, 'Clean Machine', '🫧', 'Clean 500 germs', 3, 23),
  ('germpatrol', 'hardWins', 1, 'Hard Mode Hero', '🦸', 'Win Germ Patrol on Hard', 3, 24),
  ('doodletelephone', 'favs', 10, 'Fan Art', '🖼️', 'Get 10 favorite-drawing votes', 1, 20),
  ('doodletelephone', 'favs', 50, 'Gallery Star', '🌟', 'Get 50 favorite-drawing votes', 3, 21),
  ('doodletelephone', 'drawGot', 25, 'Clear Doodler', '✏️', 'Have 25 drawings guessed right', 1, 22),
  ('doodletelephone', 'homes', 1, 'Back Home', '🏠', 'Have your chain come back home', 1, 23),
  ('doodletelephone', 'homes', 10, 'Homing Pigeon', '🕊️', 'Have 10 of your chains come back home', 3, 24),
  ('doodletelephone', 'perfect', 1, 'Perfect Chain', '🌈', 'Be in a perfect chain', 2, 25),
  ('wordgarden', 'bingos', 1, 'Full Bloom', '🌈', 'Use all 7 tiles in one word', 2, 20),
  ('wordgarden', 'bingos', 10, 'Rainbow Garden', '🌈', 'Use all 7 tiles in one word 10 times', 4, 21),
  ('wordgarden', 'bestWord', 30, 'Big Word', '🌻', 'Score 30 or more with one word', 1, 22),
  ('wordgarden', 'bestWord', 60, 'Giant Sunflower', '🌻', 'Score 60 or more with one word', 3, 23),
  ('wordgarden', 'bestScore', 200, 'Green Thumb', '👍', 'Score 200 or more in one game', 2, 24),
  ('wordgarden', 'words', 100, 'Word Sprout', '🌱', 'Make 100 words', 1, 25),
  ('wordgarden', 'words', 500, 'Word Gardener', '🌳', 'Make 500 words', 3, 26),
  -- Word Shake (word-shake/supabase/word_shake.sql): words nobody else found, longest word, best round
  ('wordshake', 'unique', 25, 'Shake It Up', '🎲', 'Find 25 words nobody else found in Word Shake', 1, 20),
  ('wordshake', 'unique', 100, 'Word Detective', '🔍', 'Find 100 words nobody else found in Word Shake', 2, 21),
  ('wordshake', 'unique', 500, 'Shake Master', '🌪️', 'Find 500 words nobody else found in Word Shake', 4, 22),
  ('wordshake', 'words', 200, 'Word Collector', '📚', 'Find 200 words in Word Shake', 2, 23),
  ('wordshake', 'longest', 6, 'Six Letters', '📏', 'Find a word with 6 letters or more in Word Shake', 1, 24),
  ('wordshake', 'longest', 8, 'Mega Word', '🦕', 'Find a word with 8 letters or more in Word Shake', 3, 25),
  ('wordshake', 'bestRound', 15, 'Big Shake', '⚡', 'Score 15 points in one round of Word Shake', 2, 26),
  -- Brain Wager (brain-wager/supabase/brain_wager.sql, which adds these too): right answers, perfect rounds, tournaments won
  ('brainwager', 'correct', 50, 'Smarty Pants', '🤓', 'Get 50 Brain Wager questions right', 1, 20),
  ('brainwager', 'correct', 250, 'Walking Encyclopedia', '📖', 'Get 250 Brain Wager questions right', 2, 21),
  ('brainwager', 'correct', 1000, 'Know-It-All', '🧠', 'Get 1,000 Brain Wager questions right', 4, 22),
  ('brainwager', 'perfect', 1, 'Perfect Round', '💯', 'Get every question right in a Brain Wager round', 3, 23),
  ('brainwager', 'titles', 1, 'Tournament Champ', '🏆', 'Win a Brain Wager tournament', 2, 24),
  ('brainwager', 'titles', 5, 'Dynasty', '👑', 'Win 5 Brain Wager tournaments', 4, 25),
  -- Sudogku Race (dogdoku-race/supabase/dogdoku_race.sql): puzzles finished first, puzzles finished, dogs found
  ('dogdokurace', 'firsts', 5, 'Quick Paws', '⚡', 'Finish first in 5 Sudogku Race puzzles', 1, 20),
  ('dogdokurace', 'firsts', 25, 'Speedy Sniffer', '🏎️', 'Finish first in 25 Sudogku Race puzzles', 3, 21),
  ('dogdokurace', 'solved', 20, 'Race Regular', '🏁', 'Finish 20 Sudogku Race puzzles', 1, 22),
  ('dogdokurace', 'solved', 100, 'Marathon Mutt', '🐕‍🦺', 'Finish 100 Sudogku Race puzzles', 3, 23),
  ('dogdokurace', 'dogs', 250, 'Dog Spotter', '🔭', 'Find 250 dogs in Sudogku Race', 2, 24),
  -- Bonus Round (bonus-round/supabase/bonus_round.sql): levels solved, solved on the first try, challenges won
  ('bonusround', 'level', 1, 'Puzzle Opener', '🎁', 'Solve a level of Bonus Round', 1, 1),
  ('bonusround', 'level', 10, 'Phrase Finder', '🎁', 'Solve 10 levels of Bonus Round', 1, 2),
  ('bonusround', 'level', 50, 'Letter Picker', '🎁', 'Solve 50 levels of Bonus Round', 2, 3),
  ('bonusround', 'level', 150, 'Puzzle Pro', '🎁', 'Solve 150 levels of Bonus Round', 3, 4),
  ('bonusround', 'level', 300, 'Phrase Master', '🎁', 'Solve 300 levels of Bonus Round', 3, 5),
  ('bonusround', 'level', 500, 'Grand Prize', '🎁', 'Solve all 500 levels of Bonus Round', 4, 6),
  ('bonusround', 'perfects', 10, 'First Try', '⭐', 'Solve 10 levels of Bonus Round on the first try', 1, 7),
  ('bonusround', 'perfects', 50, 'Lucky Letters', '⭐', 'Solve 50 levels of Bonus Round on the first try', 2, 8),
  ('bonusround', 'perfects', 200, 'Mind Over Letters', '⭐', 'Solve 200 levels of Bonus Round on the first try', 4, 9),
  ('bonusround', 'duelWins', 1, 'Challenge Won', '📬', 'Win a Bonus Round challenge', 1, 10),
  ('bonusround', 'duelWins', 10, 'Tough to Beat', '📬', 'Win 10 Bonus Round challenges', 2, 11),
  ('bonusround', 'duelWins', 25, 'Challenge Champ', '📬', 'Win 25 Bonus Round challenges', 3, 12),
  -- Bonus Round Race: puzzles solved first, puzzles solved
  ('bonusroundrace', 'firsts', 5, 'Fast Fingers', '⚡', 'Solve 5 Bonus Round Race puzzles first', 1, 20),
  ('bonusroundrace', 'firsts', 25, 'Lightning Letters', '🌩️', 'Solve 25 Bonus Round Race puzzles first', 3, 21),
  ('bonusroundrace', 'solved', 20, 'Beat the Clock', '⏱️', 'Solve 20 Bonus Round Race puzzles', 1, 22),
  ('bonusroundrace', 'solved', 100, 'Phrase Machine', '🤖', 'Solve 100 Bonus Round Race puzzles', 3, 23),
  -- Cryptograms (stats/supabase/level_games.sql): levels solved, solved with no help, challenges won
  ('cryptograms', 'level', 1, 'Code Cracker', '🔐', 'Solve a level of Cryptograms', 1, 1),
  ('cryptograms', 'level', 10, 'Secret Reader', '🔐', 'Solve 10 levels of Cryptograms', 1, 2),
  ('cryptograms', 'level', 50, 'Cipher Scout', '🔐', 'Solve 50 levels of Cryptograms', 2, 3),
  ('cryptograms', 'level', 150, 'Code Breaker', '🔐', 'Solve 150 levels of Cryptograms', 3, 4),
  ('cryptograms', 'level', 300, 'Cipher Master', '🔐', 'Solve 300 levels of Cryptograms', 3, 5),
  ('cryptograms', 'level', 500, 'Keeper of Secrets', '🔐', 'Solve all 500 levels of Cryptograms', 4, 6),
  ('cryptograms', 'perfects', 25, 'No Hints Needed', '⭐', 'Solve 25 levels of Cryptograms with no help', 1, 7),
  ('cryptograms', 'perfects', 100, 'Sharp Mind', '⭐', 'Solve 100 levels of Cryptograms with no help', 2, 8),
  ('cryptograms', 'perfects', 300, 'Pure Genius', '⭐', 'Solve 300 levels of Cryptograms with no help', 4, 9),
  ('cryptograms', 'duelWins', 1, 'Challenge Won', '📬', 'Win a Cryptograms challenge', 1, 10),
  ('cryptograms', 'duelWins', 10, 'Tough to Beat', '📬', 'Win 10 Cryptograms challenges', 2, 11),
  ('cryptograms', 'duelWins', 25, 'Challenge Champ', '📬', 'Win 25 Cryptograms challenges', 3, 12),
  -- Calc Quest (stats/supabase/level_games.sql): levels solved, solved with no help, challenges won
  ('calcquest', 'level', 1, 'Key Presser', '🧮', 'Solve a level of Calc Quest', 1, 1),
  ('calcquest', 'level', 10, 'Number Hunter', '🧮', 'Solve 10 levels of Calc Quest', 1, 2),
  ('calcquest', 'level', 50, 'Quick Calculator', '🧮', 'Solve 50 levels of Calc Quest', 2, 3),
  ('calcquest', 'level', 120, 'Number Ninja', '🧮', 'Solve 120 levels of Calc Quest', 3, 4),
  ('calcquest', 'level', 240, 'Math Wizard', '🧮', 'Solve 240 levels of Calc Quest', 3, 5),
  ('calcquest', 'level', 360, 'Calc Champion', '🧮', 'Solve all 360 levels of Calc Quest', 4, 6),
  ('calcquest', 'perfects', 25, 'On My Own', '⭐', 'Solve 25 levels of Calc Quest with no help', 1, 7),
  ('calcquest', 'perfects', 100, 'Big Brain', '⭐', 'Solve 100 levels of Calc Quest with no help', 2, 8),
  ('calcquest', 'perfects', 300, 'Human Calculator', '⭐', 'Solve 300 levels of Calc Quest with no help', 4, 9),
  ('calcquest', 'duelWins', 1, 'Challenge Won', '📬', 'Win a Calc Quest challenge', 1, 10),
  ('calcquest', 'duelWins', 10, 'Tough to Beat', '📬', 'Win 10 Calc Quest challenges', 2, 11),
  ('calcquest', 'duelWins', 25, 'Challenge Champ', '📬', 'Win 25 Calc Quest challenges', 3, 12),
  -- Cryptogram Race: quotes finished first, quotes finished
  ('cryptogramsrace', 'firsts', 5, 'Quick Decoder', '⚡', 'Finish first in 5 quotes of Cryptogram Race', 1, 20),
  ('cryptogramsrace', 'firsts', 25, 'Lightning Decoder', '🌩️', 'Finish first in 25 quotes of Cryptogram Race', 3, 21),
  ('cryptogramsrace', 'solved', 20, 'Quote Collector', '🏁', 'Finish 20 quotes of Cryptogram Race', 1, 22),
  ('cryptogramsrace', 'solved', 100, 'Quote Machine', '🤖', 'Finish 100 quotes of Cryptogram Race', 3, 23),
  -- Calc Quest Race: rounds finished first, rounds finished
  ('calcquestrace', 'firsts', 5, 'Fast Fingers', '⚡', 'Finish first in 5 rounds of Calc Quest Race', 1, 20),
  ('calcquestrace', 'firsts', 25, 'Lightning Keys', '🌩️', 'Finish first in 25 rounds of Calc Quest Race', 3, 21),
  ('calcquestrace', 'solved', 20, 'Race Regular', '🏁', 'Finish 20 rounds of Calc Quest Race', 1, 22),
  ('calcquestrace', 'solved', 100, 'Number Machine', '🤖', 'Finish 100 rounds of Calc Quest Race', 3, 23),
  -- Sudogku (the Dog Path)
  ('dogdoku', 'bestStreak', 3, 'Good Pup', '🔥', 'Win 3 levels in a row', 1, 1),
  ('dogdoku', 'bestStreak', 5, 'Fetch Fan', '🔥', 'Win 5 levels in a row', 1, 2),
  ('dogdoku', 'bestStreak', 10, 'Top Dog', '🔥', 'Win 10 levels in a row', 2, 3),
  ('dogdoku', 'bestStreak', 15, 'Pack Leader', '🔥', 'Win 15 levels in a row', 2, 4),
  ('dogdoku', 'bestStreak', 20, 'Super Sniffer', '🔥', 'Win 20 levels in a row', 3, 5),
  ('dogdoku', 'bestStreak', 30, 'Best in Show', '🔥', 'Win 30 levels in a row', 3, 6),
  ('dogdoku', 'bestStreak', 40, 'Hot Dog', '🔥', 'Win 40 levels in a row', 3, 7),
  ('dogdoku', 'bestStreak', 50, 'Dog Star', '🔥', 'Win 50 levels in a row', 4, 8),
  ('dogdoku', 'bestStreak', 75, 'Howling Hero', '🔥', 'Win 75 levels in a row', 4, 9),
  ('dogdoku', 'bestStreak', 100, 'Legend of the Leash', '🔥', 'Win 100 levels in a row', 4, 10),
  ('dogdoku', 'bestPerfect', 1, 'Clean Paws', '⭐', 'Win a level without losing a heart or sniffing', 1, 11),
  ('dogdoku', 'bestPerfect', 3, 'Tidy Tails', '⭐', 'Win 3 levels in a row without losing a heart or sniffing', 1, 12),
  ('dogdoku', 'bestPerfect', 5, 'Pawfect', '⭐', 'Win 5 levels in a row without losing a heart or sniffing', 2, 13),
  ('dogdoku', 'bestPerfect', 10, 'Golden Bone', '⭐', 'Win 10 levels in a row without losing a heart or sniffing', 2, 14),
  ('dogdoku', 'bestPerfect', 15, 'Shiny Coat', '⭐', 'Win 15 levels in a row without losing a heart or sniffing', 3, 15),
  ('dogdoku', 'bestPerfect', 20, 'Crystal Collar', '⭐', 'Win 20 levels in a row without losing a heart or sniffing', 3, 16),
  ('dogdoku', 'bestPerfect', 30, 'Royal Kennel', '⭐', 'Win 30 levels in a row without losing a heart or sniffing', 4, 17),
  ('dogdoku', 'bestPerfect', 50, 'Diamond Dog', '⭐', 'Win 50 levels in a row without losing a heart or sniffing', 4, 18),
  ('dogdoku', 'wins', 1, 'First Fetch', '🏅', 'Beat 1 level', 1, 19),
  ('dogdoku', 'wins', 10, 'Puppy School', '🏅', 'Beat 10 levels', 1, 20),
  ('dogdoku', 'wins', 25, 'Sit! Stay!', '🏅', 'Beat 25 levels', 2, 21),
  ('dogdoku', 'wins', 50, 'Good Dog Graduate', '🏅', 'Beat 50 levels', 2, 22),
  ('dogdoku', 'wins', 100, 'Century Sniffer', '🏅', 'Beat 100 levels', 3, 23),
  ('dogdoku', 'wins', 150, 'Dog Park Mayor', '🏅', 'Beat 150 levels', 3, 24),
  ('dogdoku', 'wins', 200, 'Top of the Tail', '🏅', 'Beat 200 levels', 4, 25),
  ('dogdoku', 'wins', 300, 'Sudogku Master', '🏅', 'Beat 300 levels', 4, 26),
  ('dogdoku', 'breeds', 12, 'Dog Friend', '🐕', 'Meet 12 different breeds', 2, 27),
  ('dogdoku', 'breeds', 24, 'Dog Whisperer', '🐕', 'Meet 24 different breeds', 4, 28),
  ('dogdoku', 'breeds', 40, 'Dog Expert', '🐕', 'Meet 40 different breeds', 4, 29),
  ('dogdoku', 'breeds', 60, 'Every Dog in Town', '🐕', 'Meet all 60 breeds', 4, 30),
  -- Spades and Hearts (spades/supabase/spades.sql, hearts/supabase/hearts.sql)
  ('spades', 'made', 25, 'Good Guesser', '🤝', 'Make your team''s bid 25 times in Spades', 1, 20),
  ('spades', 'made', 100, 'Bid Boss', '🎯', 'Make your team''s bid 100 times in Spades', 3, 21),
  ('spades', 'nils', 1, 'Nothing Doing', '0️⃣', 'Make a Nil bid in Spades', 2, 22),
  ('spades', 'nils', 10, 'Nil Ninja', '🥷', 'Make 10 Nil bids in Spades', 3, 23),
  ('spades', 'bestScore', 500, 'Five Hundred', '🌟', 'Finish a Spades game with 500 points or more', 2, 24),
  ('hearts', 'moons', 1, 'Moon Shot', '🌙', 'Shoot the moon in Hearts', 2, 20),
  ('hearts', 'moons', 5, 'Astronaut', '🚀', 'Shoot the moon 5 times in Hearts', 4, 21),
  ('hearts', 'clean', 10, 'Squeaky Clean', '✨', 'Get through 10 rounds of Hearts with no points', 1, 22),
  ('hearts', 'clean', 50, 'Untouchable', '🛡️', 'Get through 50 rounds of Hearts with no points', 3, 23),
  -- Daily Fours (daily-fours/supabase/daily_fours.sql, which adds these too)
  ('dailyfours', 'bestStreak', 3, 'Warming Up', '🔥', 'Solve Daily Fours 3 days in a row', 1, 1),
  ('dailyfours', 'bestStreak', 7, 'Whole Week', '🔥', 'Solve Daily Fours 7 days in a row', 2, 2),
  ('dailyfours', 'bestStreak', 14, 'Two Weeks Strong', '🔥', 'Solve Daily Fours 14 days in a row', 2, 3),
  ('dailyfours', 'bestStreak', 30, 'Month Master', '🔥', 'Solve Daily Fours 30 days in a row', 3, 4),
  ('dailyfours', 'bestStreak', 100, 'Hundred-Day Hero', '🔥', 'Solve Daily Fours 100 days in a row', 4, 5),
  ('dailyfours', 'wins', 1, 'First Fours', '🧩', 'Solve a Daily Fours puzzle on its day', 1, 6),
  ('dailyfours', 'wins', 10, 'Group Thinker', '🧩', 'Solve 10 Daily Fours puzzles on their day', 1, 7),
  ('dailyfours', 'wins', 50, 'Super Sorter', '🧩', 'Solve 50 Daily Fours puzzles on their day', 2, 8),
  ('dailyfours', 'wins', 100, 'Fours Legend', '🧩', 'Solve 100 Daily Fours puzzles on their day', 3, 9),
  ('dailyfours', 'perfects', 1, 'Not One Mistake', '💯', 'Solve the day''s puzzle with no mistakes', 1, 10),
  ('dailyfours', 'perfects', 10, 'Sharp as a Tack', '💯', 'Solve 10 daily puzzles with no mistakes', 2, 11),
  ('dailyfours', 'perfects', 50, 'Mastermind', '💯', 'Solve 50 daily puzzles with no mistakes', 4, 12),
  ('dailyfours', 'caughtUp', 10, 'Time Traveler', '📅', 'Solve 10 past Daily Fours puzzles', 1, 13),
  -- Daily Five (daily-five/supabase/daily_five.sql, which adds these too)
  ('dailyfive', 'bestStreak', 3, 'High Three', '🔥', 'Solve Daily Five 3 days in a row', 1, 1),
  ('dailyfive', 'bestStreak', 7, 'Seven-Day Speller', '🔥', 'Solve Daily Five 7 days in a row', 2, 2),
  ('dailyfive', 'bestStreak', 30, 'Month of Words', '🔥', 'Solve Daily Five 30 days in a row', 3, 3),
  ('dailyfive', 'bestStreak', 100, 'Unstoppable', '🔥', 'Solve Daily Five 100 days in a row', 4, 4),
  ('dailyfive', 'wins', 1, 'High Five', '🖐️', 'Solve a Daily Five word on its day', 1, 5),
  ('dailyfive', 'wins', 10, 'Word Finder', '🖐️', 'Solve 10 Daily Five words', 1, 6),
  ('dailyfive', 'wins', 50, 'Word Wizard', '🖐️', 'Solve 50 Daily Five words', 2, 7),
  ('dailyfive', 'wins', 100, 'Hundred Words', '🖐️', 'Solve 100 Daily Five words', 3, 8),
  ('dailyfive', 'quick', 1, 'Quick Thinker', '⚡', 'Solve Daily Five in 3 guesses or fewer', 1, 9),
  ('dailyfive', 'quick', 10, 'Lightning Brain', '⚡', 'Solve 10 Daily Five words in 3 guesses or fewer', 2, 10),
  ('dailyfive', 'quick', 50, 'Mind Reader', '⚡', 'Solve 50 Daily Five words in 3 guesses or fewer', 4, 11),
  -- Franchise Frenzy (franchise-frenzy/supabase/franchise_frenzy.sql): level reached, athletes, events
  ('franchisefrenzy', 'level', 5, 'Rookie Owner', '🧢', 'Reach level 5 in Franchise Frenzy', 1, 1),
  ('franchisefrenzy', 'level', 10, 'Team Builder', '🏟️', 'Reach level 10 in Franchise Frenzy', 1, 2),
  ('franchisefrenzy', 'level', 20, 'League Boss', '🏆', 'Reach level 20 in Franchise Frenzy', 2, 3),
  ('franchisefrenzy', 'level', 30, 'Sports Mogul', '💼', 'Reach level 30 in Franchise Frenzy', 2, 4),
  ('franchisefrenzy', 'level', 40, 'World Champion', '🌍', 'Reach level 40 in Franchise Frenzy', 3, 5),
  ('franchisefrenzy', 'level', 60, 'Dynasty', '🐉', 'Reach level 60 in Franchise Frenzy', 3, 6),
  ('franchisefrenzy', 'level', 100, 'Living Legend', '👑', 'Reach level 100 in Franchise Frenzy', 4, 7),
  ('franchisefrenzy', 'athletes', 10, 'Scout', '🔭', 'Collect 10 star athletes', 1, 8),
  ('franchisefrenzy', 'athletes', 25, 'Talent Hunter', '🧑‍🤝‍🧑', 'Collect 25 star athletes', 2, 9),
  ('franchisefrenzy', 'athletes', 45, 'Full Roster', '📋', 'Collect 45 star athletes', 3, 10),
  ('franchisefrenzy', 'athletes', 50, 'Star Collector', '⭐', 'Collect 50 star athletes', 3, 11),
  ('franchisefrenzy', 'athletes', 75, 'All-Star Roster', '🏅', 'Collect 75 star athletes', 4, 12),
  ('franchisefrenzy', 'athletes', 95, 'Super Squad', '🌟', 'Collect 95 star athletes', 4, 13),
  ('franchisefrenzy', 'athletes', 150, 'Hall of Stars', '🏛️', 'Collect 150 star athletes', 4, 17),
  ('franchisefrenzy', 'athletes', 200, 'Galaxy of Stars', '🌌', 'Collect 200 star athletes', 4, 18),
  ('franchisefrenzy', 'athletes', 245, 'Every Star', '🌠', 'Collect all 245 star athletes: Hall of Famers and event legends too', 4, 19),
  ('franchisefrenzy', 'events', 1, 'Event Rookie', '🎉', 'Win a prize in a Franchise Frenzy event', 1, 14),
  ('franchisefrenzy', 'events', 10, 'Event Regular', '🎪', 'Win prizes in 10 events', 2, 15),
  ('franchisefrenzy', 'events', 30, 'Event Legend', '🎆', 'Win prizes in 30 events', 3, 16),
  -- Pinball (pinball/supabase/pinball.sql, which adds these too): games played, best score, missions finished
  ('pinball', 'games', 1, 'First Flip', '🕹️', 'Play a game of Pinball', 1, 1),
  ('pinball', 'games', 10, 'Flipper Fan', '👆', 'Play 10 games of Pinball', 1, 2),
  ('pinball', 'games', 50, 'Arcade Regular', '🎟️', 'Play 50 games of Pinball', 2, 3),
  ('pinball', 'games', 100, 'Pinball Hall of Fame', '🏛️', 'Play 100 games of Pinball', 3, 4),
  ('pinball', 'best', 25000, 'Bumper Buddy', '💥', 'Score 25,000 in one game of Pinball', 1, 10),
  ('pinball', 'best', 100000, 'High Scorer', '🌟', 'Score 100,000 in one game of Pinball', 2, 11),
  ('pinball', 'best', 500000, 'Score Machine', '🚀', 'Score 500,000 in one game of Pinball', 3, 12),
  ('pinball', 'best', 2000000, 'Flipper Wizard', '🧙', 'Score 2,000,000 in one game of Pinball', 4, 13),
  ('pinball', 'missions', 10, 'Mission Ready', '🎯', 'Finish 10 Pinball missions', 1, 20),
  ('pinball', 'missions', 50, 'Mission Hero', '🎖️', 'Finish 50 Pinball missions', 2, 21),
  ('pinball', 'missions', 200, 'Mission Legend', '🏆', 'Finish 200 Pinball missions', 4, 22)),
all_defs as (
  select g.game, g.fn, c.field, c.min, c.name, c.ico, format(c.need, g.title) as need, c.tier, c.sort from games g cross join common c
  union all
  select s.game, coalesce(g.fn, case s.game when 'pinball' then 'pinball_leaderboard' when 'franchisefrenzy' then 'franchise_frenzy_leaderboard' when 'dailyfours' then 'daily_fours_leaderboard' when 'dailyfive' then 'daily_five_leaderboard' when 'bonusround' then 'bonus_round_leaderboard' when 'cryptograms' then 'cryptograms_leaderboard' when 'calcquest' then 'calc_quest_leaderboard' else 'dogdoku_leaderboard' end), s.field, s.min, s.name, s.ico, s.need, s.tier, s.sort
  from special s left join games g on g.game = s.game)
insert into public.jg_medal_defs (id, game, fn, field, min, name, ico, need, tier, sort)
select game || '.' || field || '.' || min, game, fn, field, min, name, ico, need, tier, sort from all_defs
on conflict (id) do update set game = excluded.game, fn = excluded.fn, field = excluded.field, min = excluded.min,
  name = excluded.name, ico = excluded.ico, need = excluded.need, tier = excluded.tier, sort = excluded.sort;

-- ---------------------------------------------------------------- awarding
-- Give player p every medal they have reached (in one game, or all games when p_game is null).
create or replace function public.jg_award_medals(p uuid, p_game text default null, p_early boolean default false)
returns int
language plpgsql security definer set search_path = public as $$
declare
  d record;
  cur text := null;
  r jsonb;
  v numeric;
  n int := 0;
begin
  if p is null then return 0; end if;
  for d in select * from jg_medal_defs where p_game is null or game = p_game order by fn loop
    if cur is distinct from d.fn then
      cur := d.fn; r := null;
      begin
        -- the game's every-player list (<fn>_all), so medals don't depend on who saved the game or who's friends
        execute format('select x from jsonb_array_elements(public.%I()) x where x ->> ''id'' = $1 limit 1', d.fn || '_all') into r using p::text;
      exception when others then
        begin
          execute format('select x from jsonb_array_elements(public.%I()) x where x ->> ''id'' = $1 limit 1', d.fn) into r using p::text;
        exception when others then r := null; -- that game's SQL isn't set up yet
        end;
      end;
    end if;
    if r is null or jsonb_typeof(r -> d.field) <> 'number' then continue; end if;
    v := (r ->> d.field)::numeric;
    if v >= d.min then
      insert into jg_medals (player_id, medal, early) values (p, d.id, p_early) on conflict do nothing;
      if found then n := n + 1; end if;
    end if;
  end loop;
  return n;
end $$;

-- Runs when a game's result is saved (at the end of that save, so every row of the game is in).
create or replace function public.jg_medal_trigger()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- a ✏️ new name (change_name.sql) can't earn anything
  if tg_op = 'UPDATE' and to_jsonb(new) - 'name' = to_jsonb(old) - 'name' then return null; end if;
  if new.player_id is not null then
    begin
      perform jg_award_medals(new.player_id, tg_argv[0]);
    exception when others then null; -- a medal problem must never stop a game from being saved
    end;
  end if;
  return null;
end $$;

-- One trigger per game results table that exists (game key, table).
do $$
declare t record;
begin
  for t in select * from (values
    ('casino', 'casino_game_players'), ('chinesepatience', 'chinese_patience_game_players'),
    ('pinochle', 'pinochle_game_players'), ('yaniv', 'yaniv_game_players'),
    ('ctf', 'capture_the_flag_game_players'), ('familygame', 'family_game_game_players'),
    ('letterlists', 'letter_lists_game_players'), ('gemhunt', 'gem_hunt_game_players'), ('mindmatch', 'mind_match_game_players'),
    ('tiletycoon', 'tiletycoon_game_players'), ('drawguess', 'draw_guess_game_players'),
    ('twotruths', 'two_truths_game_players'), ('islandbuilders', 'island_builders_game_players'),
    ('bingo', 'bingo_game_players'), ('mindmeter', 'mind_meter_game_players'), ('echocave', 'echo_cave_game_players'),
    ('germpatrol', 'germ_patrol_game_players'), ('letterdash', 'letter_dash_game_players'), ('letterdash', 'letter_dash_solo'),
    ('doodletelephone', 'doodle_telephone_game_players'), ('wordgarden', 'word_garden_game_players'), ('wordshake', 'word_shake_game_players'),
    ('dogdokurace', 'dogdoku_race_game_players'), ('bonusroundrace', 'bonus_round_race_game_players'), ('cryptogramsrace', 'cryptograms_race_game_players'), ('calcquestrace', 'calc_quest_race_game_players'), ('brainwager', 'brain_wager_game_players'), ('ifyouwere', 'if_you_were_game_players'), ('filltheblank', 'fill_the_blank_game_players'), ('secretagents', 'secret_agents_game_players'),
    ('spades', 'spades_game_players'), ('hearts', 'hearts_game_players'),
    ('dogdoku', 'dogdoku_progress'), ('dailyfours', 'daily_fours_progress'), ('dailyfive', 'daily_five_progress'), ('franchisefrenzy', 'franchise_frenzy_saves')) as x (game, tbl)
  loop
    if to_regclass('public.' || t.tbl) is null then continue; end if;
    execute format('drop trigger if exists jg_medals on public.%I', t.tbl);
    execute format('create constraint trigger jg_medals after insert or update on public.%I
      deferrable initially deferred for each row execute function public.jg_medal_trigger(%L)', t.tbl, t.game);
  end loop;
end $$;

-- Medals already earned before medals were switched on.
do $$ begin perform public.jg_award_medals(id, null, true) from public.pinochle_players; end $$;

-- ---------------------------------------------------------------- reading
create or replace function public.jg_medal_list()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'game', game, 'name', name, 'ico', ico, 'need', need, 'tier', tier)
    order by game, sort, min), '[]'::jsonb) from jg_medal_defs;
$$;

-- One player's medals: [{ medal, earnedAt, early }]
create or replace function public.jg_medals_of(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('medal', medal, 'earnedAt', earned_at, 'early', early) order by earned_at), '[]'::jsonb)
  from jg_medals where player_id = p and not jg_hidden_from_me(p);
$$;

-- Medal counts for everyone (for the "most medals" trophy).
create or replace function public.jg_medal_counts()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(player_id, n), '{}'::jsonb)
  from (select m.player_id, count(*) as n from jg_medals m where jg_can_see(m.player_id) group by m.player_id) s;
$$;

-- 🌟 The Leaderboard's public trophies: for every game, the top number in each column of its leaderboard and who has it,
-- worked out over every player (hidden players left out), so only the leaders' names leave the database.
-- The standings themselves (*_leaderboard()) show only you and your friends.
-- { "<game>_leaderboard": { "<field>": { "best": n, "who": [{ "id", "name" }] } }, "all": { "games", "wins", "pct", "medals" } }
create or replace function public.jg_trophies()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  f record;
  rows jsonb;
  outj jsonb := '{}'::jsonb;
  everyone jsonb := '[]'::jsonb;
  me uuid := auth.uid();
begin
  for f in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like '%\_leaderboard\_all' and p.pronargs = 0 order by 1 loop
    begin
      execute format('select public.%I()', f.proname) into rows;
    exception when others then continue;
    end;
    select coalesce(jsonb_agg(x), '[]'::jsonb) into rows from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) x
      join pinochle_players pl on pl.id = (x ->> 'id')::uuid where not pl.hidden or pl.id = me;
    everyone := everyone || rows;
    outj := outj || jsonb_build_object(left(f.proname, -4), coalesce((
      select jsonb_object_agg(m.k, jsonb_build_object('best', m.best, 'who',
        (select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'name', x ->> 'name')) from jsonb_array_elements(rows) x
          where jsonb_typeof(x -> m.k) = 'number' and (x ->> m.k)::numeric = m.best)))
      from (select k, max((x ->> k)::numeric) as best from jsonb_array_elements(rows) x, jsonb_object_keys(x) k
            where jsonb_typeof(x -> k) = 'number' group by k) m
      where m.best > 0), '{}'::jsonb));
  end loop;
  -- across all games: most games, most wins, best win rate (5+ games), most medals
  outj := outj || jsonb_build_object('all', (
    with per as (
      select x ->> 'id' as id, max(x ->> 'name') as name,
        sum(coalesce((x ->> 'games')::numeric, 0)) as games, sum(coalesce((x ->> 'wins')::numeric, 0)) as wins,
        sum(coalesce((x ->> 'sure')::numeric, 0)) as sure   -- levels that can't be lost: not part of the win rate
      from jsonb_array_elements(everyone) x where jsonb_typeof(x -> 'games') = 'number' group by 1),
    vals as (
      select id, name, 'games' as k, games as v from per
      union all select id, name, 'wins', wins from per
      union all select id, name, 'pct', round(100.0 * (wins - sure) / (games - sure)) from per where games - sure >= 5
      union all select m.player_id::text, pl.name, 'medals', count(*) from jg_medals m join pinochle_players pl on pl.id = m.player_id
        where not pl.hidden or pl.id = me group by m.player_id, pl.name),
    best as (select k, max(v) as b from vals group by k)
    select coalesce(jsonb_object_agg(best.k, jsonb_build_object('best', best.b, 'who',
      (select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name)) from vals v where v.k = best.k and v.v = best.b))), '{}'::jsonb)
    from best where best.b > 0));
  return outj;
end $$;
grant execute on function public.jg_trophies() to anon, authenticated;

-- The signed-in player: catch up on any medals a trigger missed, then list them.
create or replace function public.jg_my_medals()
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  perform jg_award_medals(auth.uid());
  return jg_medals_of(auth.uid());
end $$;

revoke all on function public.jg_award_medals(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.jg_medal_trigger() from public, anon, authenticated;
grant execute on function public.jg_medal_list() to anon, authenticated;
grant execute on function public.jg_medals_of(uuid) to anon, authenticated;
grant execute on function public.jg_medal_counts() to anon, authenticated;
revoke all on function public.jg_my_medals() from public, anon;
grant execute on function public.jg_my_medals() to authenticated;
