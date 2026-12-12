START TRANSACTION;
CREATE TEMPORARY TABLE review136_ids (rid CHAR(36) PRIMARY KEY);
INSERT INTO review136_ids VALUES ('3d7d20ed-b02b-44fa-8ef6-400b7f533b4e'),
('47d113e9-49fd-4a65-a8c2-2852899a322e'),
('f1f3e941-d3e5-4be6-ada1-53a5b5ab910b'),
('6241f484-658c-4e57-a90c-1fe0cbb28df1'),
('3e58bbae-8b9c-41b7-8e43-49d8ef30e10b'),
('e4c0f555-882c-458b-9f7c-d2943080cd6c'),
('8c11690f-7632-461a-b918-460840728748'),
('736f8a34-d7d1-463d-96d9-dd24ccbbf53d'),
('bdbabbac-3e65-5be1-bcfc-88675ad9e6fc'),
('54e92192-935e-5c22-b901-da9e2618bae2'),
('b2e9ecdf-f26e-54eb-9796-e9083e424d41'),
('d6994d6c-57ab-562c-8d51-19267e81d412'),
('b5dd3f57-468f-567f-a91f-4d425f6dc43b'),
('ff3389d2-8335-5d02-b57d-1960e3681cd5'),
('8c60677a-b780-5546-a8c1-84a0fbaabab0'),
('68b4e9a5-ed8c-5f3e-a7e3-745d473f2f06'),
('06684b36-825f-5cdb-a9a6-2ec46f1c15e5'),
('7edf7fe7-4ab5-54cb-bd18-468bcc52e564'),
('5732f918-4852-54a5-8bd7-19d52dbdc5bc'),
('e5bbfe2f-e4e7-5419-8235-3faa8e7a8ac1'),
('622c1f65-60b1-528f-9fd1-f92446fdbe67'),
('3153a1db-e7b0-577b-b5a5-9d7b5fa9f075'),
('e423d4a3-07e5-5232-b1f4-cb6a8aa52ac0'),
('6bb06ed4-1a85-55c1-a755-861a4f2e1c52'),
('2c3a17c5-6515-52e6-9d9b-45b878ff13e3'),
('9d9b0396-02d3-57aa-ae24-20df922e6c5e'),
('991d1b55-2ad2-53bf-8fc4-007a806144e8'),
('adc08c61-aba0-5ff1-9dd9-140ba2ec88aa'),
('9537ddf5-3593-534c-9ff8-5ed652239e41'),
('767a36e1-b021-5e0a-bf27-41e97ee86942'),
('b348a20b-8039-5369-8910-99bc222c3f0c'),
('e0d629cb-b21b-5962-8464-78111cf62d3a'),
('cb6f927d-53f3-546d-866f-05019cd6b526'),
('b6955a5b-2ff0-584d-9e62-25f713be2a3a'),
('e435faf8-7df7-530c-9f57-a95e9acf26a0'),
('110ef6b4-b66a-5d2e-8d56-188cdb1f51d6'),
('f314a4de-ec47-5aa2-9c22-fe1eff8814cb'),
('019073f2-df56-5cf9-bce7-673162225136'),
('1e41db5c-d0d9-56c9-b39a-9d904cf160b2'),
('0156a0fd-7b78-52e9-89f8-210e0885d10c'),
('89ac5054-05b0-5378-b37f-e7114f640c49');
CREATE TEMPORARY TABLE review136_before AS
SELECT r.public_id AS rid FROM concept_relations r JOIN review136_ids i ON i.rid=r.public_id
WHERE r.relation_type='CONTRAST';

UPDATE concept_relations SET relation_type='CONTRAST', note='bolso کیف دستی است و bolsa می‌تواند کیسه یا بورس باشد', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='3d7d20ed-b02b-44fa-8ef6-400b7f533b4e' AND relation_type='SYNONYM' AND HEX(note)=HEX('معنی مشترک: ساک دستی')
AND source_concept_public_id='0c0f2ec1-916a-54b5-ae22-b9ebe8a18a5c' AND target_concept_public_id='d99266ae-48e4-4eec-a269-8d47d7c77579'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='0c0f2ec1-916a-54b5-ae22-b9ebe8a18a5c' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('la bolsa'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='d99266ae-48e4-4eec-a269-8d47d7c77579' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('el bolso'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='0c0f2ec1-916a-54b5-ae22-b9ebe8a18a5c' AND other.target_concept_public_id='d99266ae-48e4-4eec-a269-8d47d7c77579') OR (other.source_concept_public_id='d99266ae-48e4-4eec-a269-8d47d7c77579' AND other.target_concept_public_id='0c0f2ec1-916a-54b5-ae22-b9ebe8a18a5c')));
UPDATE concept_relations SET relation_type='CONTRAST', note='aparecer ظاهر شدن، parecer به نظر رسیدن', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='47d113e9-49fd-4a65-a8c2-2852899a322e' AND relation_type='ANTONYM' AND HEX(note)=HEX('متضاد پیشوندی')
AND source_concept_public_id='1227723c-9d0d-4d5e-a929-a4d5f878b853' AND target_concept_public_id='c913ecee-4272-453d-b96d-81b6274de012'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='1227723c-9d0d-4d5e-a929-a4d5f878b853' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('Parecer'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='c913ecee-4272-453d-b96d-81b6274de012' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('Aparecer'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='1227723c-9d0d-4d5e-a929-a4d5f878b853' AND other.target_concept_public_id='c913ecee-4272-453d-b96d-81b6274de012') OR (other.source_concept_public_id='c913ecee-4272-453d-b96d-81b6274de012' AND other.target_concept_public_id='1227723c-9d0d-4d5e-a929-a4d5f878b853')));
UPDATE concept_relations SET relation_type='CONTRAST', note='recordar به یاد آوردن، acordar توافق کردن، acordarse de به یاد آوردن', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='f1f3e941-d3e5-4be6-ada1-53a5b5ab910b' AND relation_type='SYNONYM' AND HEX(note)=HEX('معنی مشترک: به یاد آوردن')
AND source_concept_public_id='359504ec-97f9-451f-8ac8-346f3ebd4015' AND target_concept_public_id='69fc1d22-a49a-55d6-98be-e08b03bd2fa4'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='359504ec-97f9-451f-8ac8-346f3ebd4015' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('Recordar'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='69fc1d22-a49a-55d6-98be-e08b03bd2fa4' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('acordar'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='359504ec-97f9-451f-8ac8-346f3ebd4015' AND other.target_concept_public_id='69fc1d22-a49a-55d6-98be-e08b03bd2fa4') OR (other.source_concept_public_id='69fc1d22-a49a-55d6-98be-e08b03bd2fa4' AND other.target_concept_public_id='359504ec-97f9-451f-8ac8-346f3ebd4015')));
UPDATE concept_relations SET relation_type='CONTRAST', note='cuarto چهارم یا اتاق، cuatro چهار', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='6241f484-658c-4e57-a90c-1fe0cbb28df1' AND relation_type='SYNONYM' AND HEX(note)=HEX('معنی مشترک: چهارم')
AND source_concept_public_id='40603d9f-e56b-52ce-884f-e22d2e2bd7e0' AND target_concept_public_id='df367bd1-8244-5ad3-a42f-48fb6b3a297f'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='40603d9f-e56b-52ce-884f-e22d2e2bd7e0' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('El cuarto / cuarta'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='df367bd1-8244-5ad3-a42f-48fb6b3a297f' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('cuatro'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='40603d9f-e56b-52ce-884f-e22d2e2bd7e0' AND other.target_concept_public_id='df367bd1-8244-5ad3-a42f-48fb6b3a297f') OR (other.source_concept_public_id='df367bd1-8244-5ad3-a42f-48fb6b3a297f' AND other.target_concept_public_id='40603d9f-e56b-52ce-884f-e22d2e2bd7e0')));
UPDATE concept_relations SET relation_type='CONTRAST', note='brazo بازو، un abrazo یک آغوش', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='3e58bbae-8b9c-41b7-8e43-49d8ef30e10b' AND relation_type='ANTONYM' AND HEX(note)=HEX('متضاد پیشوندی')
AND source_concept_public_id='42e9b6c9-2ff0-55b3-9270-33542a4c3459' AND target_concept_public_id='6136814e-fa15-45ee-92d8-f410cb4e08f5'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='42e9b6c9-2ff0-55b3-9270-33542a4c3459' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('El brazo'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='6136814e-fa15-45ee-92d8-f410cb4e08f5' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('Un abrazo'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='42e9b6c9-2ff0-55b3-9270-33542a4c3459' AND other.target_concept_public_id='6136814e-fa15-45ee-92d8-f410cb4e08f5') OR (other.source_concept_public_id='6136814e-fa15-45ee-92d8-f410cb4e08f5' AND other.target_concept_public_id='42e9b6c9-2ff0-55b3-9270-33542a4c3459')));
UPDATE concept_relations SET relation_type='CONTRAST', note='aprender یاد گرفتن، prender روشن یا دستگیر کردن', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='e4c0f555-882c-458b-9f7c-d2943080cd6c' AND relation_type='ANTONYM' AND HEX(note)=HEX('متضاد پیشوندی')
AND source_concept_public_id='47886a44-b29c-5083-982a-7fde25f12074' AND target_concept_public_id='66b19eca-871e-46f5-8e58-f58e2b67db91'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='47886a44-b29c-5083-982a-7fde25f12074' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('prender'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='66b19eca-871e-46f5-8e58-f58e2b67db91' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('Aprender'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='47886a44-b29c-5083-982a-7fde25f12074' AND other.target_concept_public_id='66b19eca-871e-46f5-8e58-f58e2b67db91') OR (other.source_concept_public_id='66b19eca-871e-46f5-8e58-f58e2b67db91' AND other.target_concept_public_id='47886a44-b29c-5083-982a-7fde25f12074')));
UPDATE concept_relations SET relation_type='CONTRAST', note='apagar خاموش کردن، pagar پرداخت کردن', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='8c11690f-7632-461a-b918-460840728748' AND relation_type='ANTONYM' AND HEX(note)=HEX('متضاد پیشوندی')
AND source_concept_public_id='a59b07eb-9902-43b6-b625-c1d51a1817ae' AND target_concept_public_id='fb5f0e44-c3fc-5d7b-a284-42b6b345de4d'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='a59b07eb-9902-43b6-b625-c1d51a1817ae' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('Pagar'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='fb5f0e44-c3fc-5d7b-a284-42b6b345de4d' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('apagar'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='a59b07eb-9902-43b6-b625-c1d51a1817ae' AND other.target_concept_public_id='fb5f0e44-c3fc-5d7b-a284-42b6b345de4d') OR (other.source_concept_public_id='fb5f0e44-c3fc-5d7b-a284-42b6b345de4d' AND other.target_concept_public_id='a59b07eb-9902-43b6-b625-c1d51a1817ae')));
UPDATE concept_relations SET relation_type='CONTRAST', note='probar امتحان کردن، aprobar تأیید یا قبول شدن', version=version+1
WHERE owner_user_id IS NULL AND deleted_at IS NULL AND source='SEED' AND is_bidirectional=1
AND public_id='736f8a34-d7d1-463d-96d9-dd24ccbbf53d' AND relation_type='ANTONYM' AND HEX(note)=HEX('متضاد پیشوندی')
AND source_concept_public_id='b412041a-88b9-5cb1-a1f7-b7eb014f27c9' AND target_concept_public_id='d3c4a1e8-8503-5bd7-8d76-04c272a77471'
AND EXISTS (SELECT 1 FROM concepts a JOIN contents ca ON ca.concept_id=a.id WHERE a.id=source_concept_id AND a.public_id='b412041a-88b9-5cb1-a1f7-b7eb014f27c9' AND a.active=1 AND a.status='published' AND a.owner_user_id IS NULL AND ca.language_code='es' AND HEX(ca.content_text)=HEX('Aprobar'))
AND EXISTS (SELECT 1 FROM concepts b JOIN contents cb ON cb.concept_id=b.id WHERE b.id=target_concept_id AND b.public_id='d3c4a1e8-8503-5bd7-8d76-04c272a77471' AND b.active=1 AND b.status='published' AND b.owner_user_id IS NULL AND cb.language_code='es' AND HEX(cb.content_text)=HEX('Probar'))
AND NOT EXISTS (SELECT 1 FROM concept_relations other WHERE other.owner_user_id IS NULL AND other.relation_type='CONTRAST' AND ((other.source_concept_public_id='b412041a-88b9-5cb1-a1f7-b7eb014f27c9' AND other.target_concept_public_id='d3c4a1e8-8503-5bd7-8d76-04c272a77471') OR (other.source_concept_public_id='d3c4a1e8-8503-5bd7-8d76-04c272a77471' AND other.target_concept_public_id='b412041a-88b9-5cb1-a1f7-b7eb014f27c9')));
-- Reviewed reference pairs only. Preserve existing links and tombstones.
INSERT INTO concept_relations
(public_id,source_concept_id,source_concept_public_id,target_concept_id,target_concept_public_id,
 relation_type,is_bidirectional,confidence,source,note)
SELECT p.rid,a.id,a.public_id,b.id,b.public_id,'CONTRAST',1,0.95,'SEED',p.label
FROM (
SELECT 'bdbabbac-3e65-5be1-bcfc-88675ad9e6fc' AS rid, '04bf659b-e7e9-52c1-a7dd-f0efb0a4d295' AS aid, 'ac1b2a3f-8306-53be-a983-675d7acc6e74' AS bid, 'el trono' AS lhs, 'el torno' AS rhs, 'torno ↔ trono' AS label
UNION ALL
SELECT '54e92192-935e-5c22-b901-da9e2618bae2' AS rid, '0c08bfc6-90cf-4cf4-a1a2-aff0ca60271d' AS aid, '0eae497c-9831-50d4-b01b-f512904b79fc' AS bid, 'Cine' AS lhs, 'cien / ciento' AS rhs, 'cien ↔ cine' AS label
UNION ALL
SELECT 'b2e9ecdf-f26e-54eb-9796-e9083e424d41' AS rid, '0dbe84f4-be20-5d8a-9268-bf323af0ccb8' AS aid, 'bdfc482e-faa7-5e7a-b130-9f83774be1d5' AS bid, 'turco / turca' AS lhs, 'el truco' AS rhs, 'truco ↔ turco' AS label
UNION ALL
SELECT 'd6994d6c-57ab-562c-8d51-19267e81d412' AS rid, '0f9f4a42-a467-44bc-a083-66bbee925f85' AS aid, 'f8e6c75b-19b8-5846-b322-7d46a4daff5a' AS bid, 'he' AS lhs, '¡eh!' AS rhs, 'eh ↔ he' AS label
UNION ALL
SELECT 'b5dd3f57-468f-567f-a91f-4d425f6dc43b' AS rid, '11236d91-4708-53e1-9630-0e9a73d513a8' AS aid, '7ea99f76-c8e3-4bed-902d-8d1e06b3effa' AS bid, '¡bah!' AS lhs, 'va' AS rhs, 'bah ↔ va' AS label
UNION ALL
SELECT 'ff3389d2-8335-5d02-b57d-1960e3681cd5' AS rid, '14467be5-1d3c-4605-8448-88df629f4867' AS aid, '50b13c48-1f20-47a0-9ccb-e85bfda8130e' AS bid, 'Pedalera' AS lhs, 'pedalear' AS rhs, 'pedalear ↔ pedalera' AS label
UNION ALL
SELECT '8c60677a-b780-5546-a8c1-84a0fbaabab0' AS rid, '189017cd-a401-594f-888e-a97cbedaabdf' AS aid, '36337451-1070-5cb4-b2ae-8cf4111cb099' AS bid, 'provenir' AS lhs, 'el porvenir' AS rhs, 'porvenir ↔ provenir' AS label
UNION ALL
SELECT '68b4e9a5-ed8c-5f3e-a7e3-745d473f2f06' AS rid, '1e1a14fb-66ef-53b7-a218-8cb98e86a767' AS aid, 'a65b664e-da22-55d9-b780-b41cfdaf6219' AS bid, 'el caso' AS lhs, 'el caos' AS rhs, 'caos ↔ caso' AS label
UNION ALL
SELECT '06684b36-825f-5cdb-a9a6-2ec46f1c15e5' AS rid, '2229ecb7-f107-552c-a436-1a0ffb6332a4' AS aid, '5c24973e-9187-539f-b611-07b44c09f554' AS bid, 'Alguno / alguna' AS lhs, 'La laguna' AS rhs, 'alguna ↔ laguna' AS label
UNION ALL
SELECT '7edf7fe7-4ab5-54cb-bd18-468bcc52e564' AS rid, '24ac505a-5d7e-4d3e-814e-ec40be532a0f' AS aid, '9e91e915-afd9-57fa-b781-468e4db3cd44' AS bid, 'Algo' AS lhs, 'el lago' AS rhs, 'algo ↔ lago' AS label
UNION ALL
SELECT '5732f918-4852-54a5-8bd7-19d52dbdc5bc' AS rid, '2c6fe760-21e5-5c90-8d1c-ea980c1673d3' AS aid, '639386f9-cc7c-4b95-a6b8-18bb9b5e2d66' AS bid, 'el cero' AS lhs, 'Creo' AS rhs, 'cero ↔ creo' AS label
UNION ALL
SELECT 'e5bbfe2f-e4e7-5419-8235-3faa8e7a8ac1' AS rid, '3c60df6a-f43e-5ea5-9527-0c7185bcdcea' AS aid, '64d5be71-618b-4b5b-b649-07008d29ce36' AS bid, 'el pato / la pata' AS lhs, 'Apto / apta' AS rhs, 'apto ↔ pato' AS label
UNION ALL
SELECT '622c1f65-60b1-528f-9fd1-f92446fdbe67' AS rid, '3e255a30-00ec-56f9-baaf-e8f1519cea92' AS aid, 'eb0e592e-447f-5e76-8ded-fdedf061bcfb' AS bid, 'el carbón' AS lhs, 'el cabrón / la cabrona' AS rhs, 'cabrón ↔ carbón' AS label
UNION ALL
SELECT '3153a1db-e7b0-577b-b5a5-9d7b5fa9f075' AS rid, '4795dd67-4fbd-5bf9-afdc-45d7f358e089' AS aid, 'b2e23a50-9905-531c-b0d3-07fbda91d363' AS bid, 'el prado' AS lhs, 'pardo/a' AS rhs, 'pardo ↔ prado' AS label
UNION ALL
SELECT 'e423d4a3-07e5-5232-b1f4-cb6a8aa52ac0' AS rid, '55e6de77-68aa-4d2d-8d1d-3b24aab26f6f' AS aid, '6d4113d0-9c41-5792-af6f-73f87c1aa6f7' AS bid, 'sea' AS lhs, 'Ese / esa' AS rhs, 'esa ↔ sea' AS label
UNION ALL
SELECT '6bb06ed4-1a85-55c1-a755-861a4f2e1c52' AS rid, '5e443392-6ccc-5ee8-93d5-126f09082b8d' AS aid, '855cb8ad-c344-5e5f-bfc7-c60eb141355a' AS bid, 'la rama' AS lhs, 'el arma' AS rhs, 'arma ↔ rama' AS label
UNION ALL
SELECT '2c3a17c5-6515-52e6-9d9b-45b878ff13e3' AS rid, '6131c93d-0fce-419f-b671-1a9b4575474e' AS aid, 'd44c68ea-4fef-4c4c-aecb-3b3d45c71ff6' AS bid, 'Nada' AS lhs, 'anda' AS rhs, 'anda ↔ nada' AS label
UNION ALL
SELECT '9d9b0396-02d3-57aa-ae24-20df922e6c5e' AS rid, '6c25e224-ebfc-4155-b5f6-67c54032b64e' AS aid, 'a50f2869-5207-53fc-9e49-1bc657d59440' AS bid, 'Contar' AS lhs, 'contra' AS rhs, 'contar ↔ contra' AS label
UNION ALL
SELECT '991d1b55-2ad2-53bf-8fc4-007a806144e8' AS rid, '6d4a496b-9469-5bda-82cd-e8fbfe2bca12' AS aid, '9c71b420-5e0d-4577-b2b0-1523461eebae' AS bid, 'el ala' AS lhs, '¡Hala!' AS rhs, 'ala ↔ hala' AS label
UNION ALL
SELECT 'adc08c61-aba0-5ff1-9dd9-140ba2ec88aa' AS rid, '6e45c4e5-00e6-5e04-9a94-42b75fed0f79' AS aid, 'e2f2d785-d0d1-45f8-b1f5-1a8d27107272' AS bid, 'el toro' AS lhs, 'Otro / otra' AS rhs, 'otro ↔ toro' AS label
UNION ALL
SELECT '9537ddf5-3593-534c-9ff8-5ed652239e41' AS rid, '6f0a9fde-539c-5900-a3b2-3c719b0519fc' AS aid, 'f7d1fe26-5da3-59a9-ac11-8a3a5250baa5' AS bid, 'el clavo' AS lhs, 'calvo/a' AS rhs, 'calvo ↔ clavo' AS label
UNION ALL
SELECT '767a36e1-b021-5e0a-bf27-41e97ee86942' AS rid, '71aac5c5-d6eb-429a-afc6-08e4e7f19f84' AS aid, 'd7359e27-76ff-4066-bbe9-2a73f5369ec9' AS bid, 'Vaya' AS lhs, 'valla' AS rhs, 'valla ↔ vaya' AS label
UNION ALL
SELECT 'b348a20b-8039-5369-8910-99bc222c3f0c' AS rid, '733bfdc8-309f-5d74-a892-cd2241b360a8' AS aid, '95c9b54f-ddf5-52cc-8242-aacf11148291' AS bid, 'nadar' AS lhs, 'Caminar / Andar' AS rhs, 'andar ↔ nadar' AS label
UNION ALL
SELECT 'e0d629cb-b21b-5962-8464-78111cf62d3a' AS rid, '742b7fdd-b00d-4ac0-bcd1-8f1991f4008e' AS aid, 'b5016d86-32f8-4a47-8089-a577ed91b661' AS bid, 'Pero' AS lhs, 'Peor' AS rhs, 'peor ↔ pero' AS label
UNION ALL
SELECT 'cb6f927d-53f3-546d-866f-05019cd6b526' AS rid, '795514e4-c9c7-5121-ac10-6e8b08fc71ef' AS aid, 'ff4f6f27-13e2-5d20-9388-e1136411e8f7' AS bid, 'sano / sana' AS lhs, 'el asno / la asna' AS rhs, 'asno ↔ sano' AS label
UNION ALL
SELECT 'b6955a5b-2ff0-584d-9e62-25f713be2a3a' AS rid, '7ef39a43-1091-43d6-be53-76544223ec8c' AS aid, 'eeefcc3f-e5fd-411b-8b53-53b0e7e7504c' AS bid, 'Hay' AS lhs, '¡Ay!' AS rhs, 'ay ↔ hay' AS label
UNION ALL
SELECT 'e435faf8-7df7-530c-9f57-a95e9acf26a0' AS rid, '8921143b-6bb3-5703-b67d-58ed5c3bdb30' AS aid, 'f5c2ac94-3fbc-4c89-9c97-42fcc9835084' AS bid, 'la guarida' AS lhs, 'Guardia' AS rhs, 'guardia ↔ guarida' AS label
UNION ALL
SELECT '110ef6b4-b66a-5d2e-8d56-188cdb1f51d6' AS rid, '9d752048-c17a-58b0-902e-f1c658e9cddb' AS aid, 'e0ea2fdf-2051-580b-a8bb-2251d416701b' AS bid, 'la lira' AS lhs, 'liar' AS rhs, 'liar ↔ lira' AS label
UNION ALL
SELECT 'f314a4de-ec47-5aa2-9c22-fe1eff8814cb' AS rid, 'a10d53fd-7abd-551d-ae4c-13c204a3a337' AS aid, 'ab1b40ae-f7e2-529a-8502-8506bdec5764' AS bid, 'por' AS lhs, 'el pro' AS rhs, 'por ↔ pro' AS label
UNION ALL
SELECT '019073f2-df56-5cf9-bce7-673162225136' AS rid, 'a1a1ab04-649a-5778-8369-ce40bfa4984c' AS aid, 'f15db4fa-5744-4ae0-a5ff-27ab851b49c0' AS bid, 'acusar' AS lhs, 'causar' AS rhs, 'acusar ↔ causar' AS label
UNION ALL
SELECT '1e41db5c-d0d9-56c9-b39a-9d904cf160b2' AS rid, 'a8c33232-2d07-53a4-a13c-d86068507e3e' AS aid, 'a8db1869-112d-490f-beba-47ce37b8b208' AS bid, 'la be' AS lhs, 've' AS rhs, 'be ↔ ve' AS label
UNION ALL
SELECT '0156a0fd-7b78-52e9-89f8-210e0885d10c' AS rid, 'b4e72b2b-c11f-5477-a8e4-717208dde1ba' AS aid, 'ceee69e3-f059-4423-99f7-1c6fa719b549' AS bid, 'serio / seria' AS lhs, 'Sería ...' AS rhs, 'seria ↔ sería' AS label
UNION ALL
SELECT '89ac5054-05b0-5378-b37f-e7114f640c49' AS rid, 'c268ddd2-8725-5047-acba-572a51eb4e19' AS aid, 'eabe7aab-fd89-5178-8faa-1e82904d9c37' AS bid, 'el saco' AS lhs, 'el asco' AS rhs, 'asco ↔ saco' AS label
) p
JOIN concepts a ON a.public_id=p.aid AND a.owner_user_id IS NULL AND a.active=1 AND a.status='published'
JOIN concepts b ON b.public_id=p.bid AND b.owner_user_id IS NULL AND b.active=1 AND b.status='published'
WHERE EXISTS (SELECT 1 FROM contents WHERE concept_id=a.id AND language_code='es' AND HEX(content_text)=HEX(p.lhs))
AND EXISTS (SELECT 1 FROM contents WHERE concept_id=b.id AND language_code='es' AND HEX(content_text)=HEX(p.rhs))
AND NOT EXISTS (
 SELECT 1 FROM concept_relations r WHERE r.owner_user_id IS NULL
 AND r.relation_type IS NOT NULL
 AND ((r.source_concept_id=a.id AND r.target_concept_id=b.id)
 OR (r.source_concept_id=b.id AND r.target_concept_id=a.id))
);

CREATE TEMPORARY TABLE review136_changed AS
SELECT r.source_concept_id AS src, r.target_concept_id AS dst
FROM concept_relations r JOIN review136_ids i ON i.rid=r.public_id
LEFT JOIN review136_before b ON b.rid=r.public_id
WHERE b.rid IS NULL AND r.relation_type='CONTRAST' AND r.deleted_at IS NULL AND r.owner_user_id IS NULL;

INSERT INTO vocabulary_revisions (revision_number,seed_version,concept_count,changelog_fa,changelog_en,published_at)
SELECT v.n, CONCAT('rev_',v.n),
(SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND active=1 AND status='published'),
'بازبینی روابط واژگان مشابه','Reviewed Spanish learning contrasts',UTC_TIMESTAMP()
FROM (SELECT GREATEST(126,COALESCE(MAX(revision_number),0))+1 AS n FROM vocabulary_revisions) v
WHERE EXISTS (SELECT 1 FROM review136_changed);

INSERT INTO vocabulary_changes (revision_id,concept_id,concept_public_id,operation,payload_json,created_at)
SELECT DISTINCT LAST_INSERT_ID(),c.id,c.public_id,'upsert',NULL,UTC_TIMESTAMP()
FROM concepts c JOIN review136_changed d ON c.id=d.src OR c.id=d.dst
WHERE c.owner_user_id IS NULL AND c.active=1 AND c.status='published';
DROP TEMPORARY TABLE review136_changed;
DROP TEMPORARY TABLE review136_before;
DROP TEMPORARY TABLE review136_ids;
COMMIT;
