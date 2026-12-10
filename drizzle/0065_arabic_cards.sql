-- Arabic becomes a card language for every card type (lib/design.ts OFFERED_CARD_LANGS). Some older designs still
-- list "ar" from the time it was offered, though it never showed: it comes off those lists, so no card gains Arabic
-- by itself. The library and the events club already offered Arabic: their lists stay as they are.
UPDATE card_designs
SET data = json_set(data, '$.langs', json((SELECT json_group_array(value) FROM json_each(card_designs.data, '$.langs') WHERE value <> 'ar')))
WHERE json_valid(data)
  AND EXISTS (SELECT 1 FROM json_each(card_designs.data, '$.langs') WHERE value = 'ar')
  AND business IN (SELECT id FROM businesses WHERE program NOT IN ('library', 'events'));
-- The same for unpublished drafts (businesses.design_draft).
UPDATE businesses
SET design_draft = json_set(design_draft, '$.langs', json((SELECT json_group_array(value) FROM json_each(businesses.design_draft, '$.langs') WHERE value <> 'ar')))
WHERE design_draft IS NOT NULL AND json_valid(design_draft)
  AND EXISTS (SELECT 1 FROM json_each(businesses.design_draft, '$.langs') WHERE value = 'ar')
  AND program NOT IN ('library', 'events');
