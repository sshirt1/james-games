-- 🏡 My House: run once, after the new pages are live. Every account that already has a house keeps everything in it, and the
-- old free-building save is switched off.
select count(public.my_house_stuff(owner)) from public.dream_house_houses;
revoke execute on function public.dream_house_save(jsonb, int) from authenticated;
