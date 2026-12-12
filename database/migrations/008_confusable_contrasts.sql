-- Reviewed reference pairs only. Preserve existing links and tombstones.
INSERT INTO concept_relations
(public_id,source_concept_id,source_concept_public_id,target_concept_id,target_concept_public_id,
 relation_type,is_bidirectional,confidence,source,note)
SELECT p.rid,a.id,a.public_id,b.id,b.public_id,'CONTRAST',1,0.95,'SEED',p.label
FROM (
SELECT '1a2f0e19-57f8-5c4c-90ac-d6983befc8ba' AS rid, '01972325-7b89-547f-a550-b781edcb4b71' AS aid, '29be7a16-40ec-557f-b24e-f8592e2e37e2' AS bid, 'la piedra' AS lhs, 'la pierna' AS rhs, 'piedra ↔ pierna' AS label
UNION ALL
SELECT '868c9b21-81e2-52a7-8afb-c1015efc44af' AS rid, '01ff37a5-109f-4f05-b7c6-2dfee9f0f6b3' AS aid, 'd44c1363-013b-5053-9318-0eee5602406a' AS bid, 'desaparecer' AS lhs, 'despedir' AS rhs, 'desaparecer ↔ despedir' AS label
UNION ALL
SELECT '62b0417b-3b24-552a-9f4d-7368b76ef72f' AS rid, '03c0dcbc-9a3f-58ac-b865-9ab98f83a812' AS aid, '41548720-3842-51f6-9c40-72e17d0a81aa' AS bid, 'regalar' AS lhs, 'Arreglar' AS rhs, 'arreglar ↔ regalar' AS label
UNION ALL
SELECT 'bae48724-78f3-5e79-8367-753e50215ef9' AS rid, '03d4fef7-0de5-429c-97ca-9f768cfd8043' AS aid, 'f9e53b10-4983-59df-87ea-04eb133cbc68' AS bid, 'la ventaja' AS lhs, 'La ventana' AS rhs, 'ventana ↔ ventaja' AS label
UNION ALL
SELECT 'fbadf7a2-e728-5e56-a91f-f080f1c068db' AS rid, '04f4a293-1a7a-56ad-b0a1-c4793d9c8510' AS aid, '9adfb92a-cf7a-4db8-a8a5-d5232b819951' AS bid, 'El lecho' AS lhs, 'la leche' AS rhs, 'leche ↔ lecho' AS label
UNION ALL
SELECT '1e498da5-2605-5656-acf6-456c5be741ad' AS rid, '05358895-3b73-5f92-a7fc-c0b8ab933f4a' AS aid, '742b7fdd-b00d-4ac0-bcd1-8f1991f4008e' AS bid, 'el perro / la perra' AS lhs, 'Pero' AS rhs, 'pero ↔ perro' AS label
UNION ALL
SELECT 'df3a246f-b1fe-5eed-852e-42c32f1120aa' AS rid, '053e53b8-624e-5c88-8331-a8773dce1309' AS aid, '339692bf-3ab2-53e5-9228-b437a481fff5' AS bid, 'aun' AS lhs, 'aún' AS rhs, 'aun ↔ aún' AS label
UNION ALL
SELECT 'edfa7eda-22ad-51e1-b8da-3cea5d5a0a38' AS rid, '0627849f-9f25-4672-a8f7-ea12e97f4cf1' AS aid, '10b36f1b-572d-55e7-8fd0-1f321a0e5472' AS bid, 'Baca' AS lhs, 'la vaca' AS rhs, 'vaca ↔ baca' AS label
UNION ALL
SELECT 'e5a2c155-a304-532a-bbd7-0c1ca7f3f542' AS rid, '083a8685-6481-55ec-b650-b1bbc2a3f72c' AS aid, 'a59b07eb-9902-43b6-b625-c1d51a1817ae' AS bid, 'pegar' AS lhs, 'Pagar' AS rhs, 'pagar ↔ pegar' AS label
UNION ALL
SELECT 'd1cde405-6508-5d6b-9978-f2f547ccbe70' AS rid, '0aeaf43b-3850-53e1-b56d-6fe450a33a59' AS aid, 'bc68f169-6a57-58fe-8dd7-da1c2920c650' AS bid, 'comprar' AS lhs, 'cobrar' AS rhs, 'comprar ↔ cobrar' AS label
UNION ALL
SELECT 'aa28b2bb-520e-53c5-ad46-4cf075cf207c' AS rid, '0aeaf43b-3850-53e1-b56d-6fe450a33a59' AS aid, 'd65f72d1-3dc1-59f7-8aa9-59bc342b13f6' AS bid, 'comprar' AS lhs, 'comparar' AS rhs, 'comprar ↔ comparar' AS label
UNION ALL
SELECT 'ecbcde3c-5b77-536f-8a77-8444f5b70458' AS rid, '0c0f2ec1-916a-54b5-ae22-b9ebe8a18a5c' AS aid, 'd99266ae-48e4-4eec-a269-8d47d7c77579' AS bid, 'la bolsa' AS lhs, 'el bolso' AS rhs, 'el bolso ↔ la bolsa' AS label
UNION ALL
SELECT '15867815-d907-5567-b20f-0bd5397e18d6' AS rid, '0da46ae1-ef0d-5838-b455-baf49cb86212' AS aid, 'df5311be-1452-4186-93e4-06111d8d14b1' AS bid, 'se' AS lhs, 'Sé' AS rhs, 'se ↔ sé' AS label
UNION ALL
SELECT 'e1fd21a4-8273-5ea6-aac6-d2e036216afa' AS rid, '0e12a86d-4530-4405-803c-a5363c242959' AS aid, '883241fd-6fc3-4444-8579-a0f04447a246' AS bid, 'El libro' AS lhs, 'Libre' AS rhs, 'el libro ↔ libre' AS label
UNION ALL
SELECT '4b3b9ee8-8108-5a4c-9759-229aa19e365d' AS rid, '0e1b5aa7-291c-4ae3-b528-cad8b557b364' AS aid, '8fc1f8c2-b080-48b7-b616-442ea0acb1e3' AS bid, 'atender' AS lhs, 'Entender' AS rhs, 'entender ↔ atender' AS label
UNION ALL
SELECT '03ff5c0c-da37-5cda-bfc2-6a19e155f76a' AS rid, '0fd9539b-5826-4a9f-86bc-606a9cc419e0' AS aid, '98090404-9b8d-50eb-b4b9-5898505da7cc' AS bid, 'el mapa' AS lhs, 'La masa' AS rhs, 'mapa ↔ masa' AS label
UNION ALL
SELECT '5bd47181-cc75-5c12-8aaf-b37cdaa3a9cd' AS rid, '110ef5ac-d7a7-4256-8907-190fc1ac0896' AS aid, 'b1c94cfd-fbbc-4575-b73e-3cc7cdbca362' AS bid, 'la ruta' AS lhs, 'la fruta' AS rhs, 'fruta ↔ ruta' AS label
UNION ALL
SELECT '2af0d021-4117-5ed3-a095-1cc0f6cd7783' AS rid, '1227723c-9d0d-4d5e-a929-a4d5f878b853' AS aid, 'c913ecee-4272-453d-b96d-81b6274de012' AS bid, 'Parecer' AS lhs, 'Aparecer' AS rhs, 'aparecer ↔ parecer' AS label
UNION ALL
SELECT '6d50b6c4-0be9-5714-afb4-00339e42e2b8' AS rid, '149e29ac-de3a-4060-890d-6636c50c4b5f' AS aid, 'e8f80b8e-8592-5baa-b195-47c0bbb77cb7' AS bid, 'evitar' AS lhs, 'invitar' AS rhs, 'evitar ↔ invitar' AS label
UNION ALL
SELECT '7e30cecb-0071-54d2-88f0-1e0f0cffbfaa' AS rid, '151d2ea4-2bef-5610-8b5c-54f4b2eeac02' AS aid, '4750b2f0-5500-4a6f-b53d-375b979e257c' AS bid, 'acertar' AS lhs, 'Aceptar' AS rhs, 'aceptar ↔ acertar' AS label
UNION ALL
SELECT '949ea628-7a9a-5777-829a-b9871c36f44a' AS rid, '163333f1-3218-5c32-b911-64ffaf7cd9a2' AS aid, '6bfab14b-8188-4be1-a347-59d01ccf7496' AS bid, 'Prometer' AS lhs, 'Permitir' AS rhs, 'permitir ↔ prometer' AS label
UNION ALL
SELECT '128a4e5b-9b63-53ab-9446-b60ea700a983' AS rid, '16a48630-1c1e-5a9c-909d-d6e12c1076c2' AS aid, 'f71c87e1-8aee-5b8c-9098-622140353be6' AS bid, 'la espalda' AS lhs, 'la espada' AS rhs, 'espalda ↔ espada' AS label
UNION ALL
SELECT 'd142158a-11fb-58ce-8c83-94943862fa1a' AS rid, '17952715-10c1-5b3b-a1b8-2b7533bb3a7f' AS aid, 'f2eb83a6-91a1-4a83-b488-c8969b496a7f' AS bid, 'revisar' AS lhs, 'Realizar' AS rhs, 'realizar ↔ revisar' AS label
UNION ALL
SELECT '4112f7e0-4b2b-53da-ad00-3a3b17ea9f5a' AS rid, '195c9931-93b5-458f-80ed-634af07cc7c3' AS aid, 'd052590a-edc1-5376-b583-3210e7897f73' AS bid, 'El año' AS lhs, 'el ano' AS rhs, 'año ↔ ano' AS label
UNION ALL
SELECT '3f35d752-bbbf-512a-814a-6caf174db790' AS rid, '19ef87aa-1f0e-423e-9f7c-d2c1593d6ea7' AS aid, '5ed2bd42-1288-45a2-b268-fa0569733b7b' AS bid, 'Tratar' AS lhs, 'Traer' AS rhs, 'traer ↔ tratar' AS label
UNION ALL
SELECT '0aff1469-122c-5e23-b809-a5af678aa83e' AS rid, '1ac3a08a-3ac6-5f18-b3f5-81ee6e947566' AS aid, '8195c666-2273-44e0-960a-c9d904f2ca84' AS bid, 'cómo' AS lhs, 'Como' AS rhs, 'como ↔ cómo' AS label
UNION ALL
SELECT 'cde1192b-fc10-5583-82d5-2cdf7eb957d5' AS rid, '1ba4aaa6-a0d4-471a-a2f6-dc7d1347a248' AS aid, '3c3079d9-a582-4890-b61e-43c2674c4c77' AS bid, 'Volver' AS lhs, 'volar' AS rhs, 'volver ↔ volar' AS label
UNION ALL
SELECT '94273893-2db0-57a3-bbfc-444920e5a684' AS rid, '1becf4e3-d336-4a0e-bd22-5d9364c0eedc' AS aid, 'de20ce64-8c84-4a65-8ee0-0085b5148287' AS bid, 'Correr' AS lhs, 'comer' AS rhs, 'comer ↔ correr' AS label
UNION ALL
SELECT 'a5a9a19e-088b-59b0-a45c-c0911d5a528d' AS rid, '1e9bd389-e42d-5ff3-a587-7ee74b7f711e' AS aid, 'a7a46518-9d3a-4e0f-950f-7fe1be538b6c' AS bid, 'la cosa' AS lhs, 'La casa' AS rhs, 'casa ↔ cosa' AS label
UNION ALL
SELECT '8e3f1edc-23a4-5286-b8ed-d59090714c86' AS rid, '203f69ff-09df-4c53-bdc4-062448739826' AS aid, '43db69b4-c3cb-5b6b-8b93-d5d43db03cc1' AS bid, 'La puerta' AS lhs, 'El huerto / la huerta' AS rhs, 'puerta ↔ huerta' AS label
UNION ALL
SELECT '7d56f74c-b32f-562a-b64f-687c3ede21b2' AS rid, '203f69ff-09df-4c53-bdc4-062448739826' AS aid, 'b9b466a1-b547-5282-b0ab-39a17d62257b' AS bid, 'La puerta' AS lhs, 'el puerto' AS rhs, 'el puerto ↔ la puerta' AS label
UNION ALL
SELECT 'abe84c57-7cf5-53cd-b375-56e2a3062b3f' AS rid, '20d13df6-d6dc-5575-af5d-a96bb57696c4' AS aid, '5f71b3b3-d5f3-53d9-9ad1-e19f76773e66' AS bid, 'el olor' AS lhs, 'el dolor' AS rhs, 'dolor ↔ olor' AS label
UNION ALL
SELECT '4e7a362d-00f2-5c19-93ec-982c1766d89d' AS rid, '217c26eb-200a-5dba-b4d5-68705d45cc77' AS aid, '861d250c-fe3b-49b3-a287-b2356bd1d0d0' AS bid, 'preciso / precisa' AS lhs, 'el precio' AS rhs, 'preciso ↔ precio' AS label
UNION ALL
SELECT '2111a0d0-ae66-565e-b294-bf27ec45bce0' AS rid, '221469f6-0d2e-5e32-bed5-1060eea86009' AS aid, 'c913ecee-4272-453d-b96d-81b6274de012' AS bid, 'Apreciar' AS lhs, 'Aparecer' AS rhs, 'aparecer ↔ apreciar' AS label
UNION ALL
SELECT '6a7e46a6-4a63-5329-9fe9-3c8f85a79f0e' AS rid, '23f76a3b-5af4-5e1a-bb72-a5ff3f0bc817' AS aid, 'e20d95f4-fcc5-5b75-a2e3-9cba36d840ce' AS bid, 'cuándo' AS lhs, 'cuando' AS rhs, 'cuando ↔ cuándo' AS label
UNION ALL
SELECT '5409be8f-f9b1-58f5-8fdf-750d6705d94f' AS rid, '25398dec-51ff-454b-870d-8722cbdecc84' AS aid, 'cb2c6b0f-2b7c-4b36-a83c-98111e013e1e' AS bid, 'El juego' AS lhs, '¡Fuego!' AS rhs, 'fuego ↔ juego' AS label
UNION ALL
SELECT '71c5383e-4199-5017-bdcd-48bb77b3119d' AS rid, '2556b10f-7c51-5a82-8dd2-8845cdcc6c4f' AS aid, '798ecca4-d3bb-4526-9537-ea039ec48bf8' AS bid, 'el dueño / la dueña' AS lhs, 'Sueño' AS rhs, 'sueño ↔ dueño' AS label
UNION ALL
SELECT '6719e019-6a0a-510f-b0d1-d8282ded6b4f' AS rid, '25ac8b14-db76-4058-a953-39274da0f8a8' AS aid, '4804df75-c965-552e-92f1-15423ae4853b' AS bid, 'Dirigir' AS lhs, 'sugerir' AS rhs, 'sugerir ↔ dirigir' AS label
UNION ALL
SELECT 'e626db91-f2f3-526b-85cf-a7550606b87c' AS rid, '261b73a8-2860-5a28-9cae-7d98df4234c6' AS aid, '4804df75-c965-552e-92f1-15423ae4853b' AS bid, 'surgir' AS lhs, 'sugerir' AS rhs, 'surgir ↔ sugerir' AS label
UNION ALL
SELECT '603730a8-ac75-5e3e-ae81-8d8d654f20ac' AS rid, '263d6ddf-22ac-4f6c-b0c7-5fcf2fab9638' AS aid, 'a66241c1-5bf4-4500-8d71-8f3c6be533b3' AS bid, 'Llamar' AS lhs, 'llegar' AS rhs, 'llamar ↔ llegar' AS label
UNION ALL
SELECT 'de395ca0-8e79-518d-9ed5-602618283f0a' AS rid, '27d3113c-4a1b-4060-8bb2-f02f0009966c' AS aid, '94fbb8e8-d494-4ccc-96be-eba4b58cf27f' AS bid, 'venir' AS lhs, 'Vivir' AS rhs, 'venir ↔ vivir' AS label
UNION ALL
SELECT 'ef669906-fc4b-5705-bcda-8fc932d921db' AS rid, '28980293-5804-51ca-b88a-ae638a277c99' AS aid, '4dbd871c-2a6a-4209-8e0c-ff684baba8f1' AS bid, 'la boca' AS lhs, 'La bota' AS rhs, 'boca ↔ bota' AS label
UNION ALL
SELECT '3287ac74-6fab-597d-80d4-71293d0d82b4' AS rid, '29a4a608-43f2-5ffe-a755-6644262dba8a' AS aid, 'bb774373-ba17-4056-88da-25d9b495f540' AS bid, 'secar' AS lhs, 'Sacar' AS rhs, 'sacar ↔ secar' AS label
UNION ALL
SELECT 'ef29d263-86b2-58ce-8d4b-ece5212952e0' AS rid, '29d57254-588a-483b-9f3f-f4aa100e36cb' AS aid, '6fffb11b-66a3-450f-9df0-5ba9d58a3841' AS bid, 'beber' AS lhs, 'Deber' AS rhs, 'deber ↔ beber' AS label
UNION ALL
SELECT '75146bad-939b-5d81-a19e-74b0a27d9989' AS rid, '2b0c5b05-c430-4fe5-b7e7-661f07ea88ed' AS aid, 'a21db722-178c-4b6a-9b21-5488d83c9daa' AS bid, 'Tomar' AS lhs, 'Tocar' AS rhs, 'tomar ↔ tocar' AS label
UNION ALL
SELECT 'fc3e12f9-6d40-51a6-948b-da324da7d506' AS rid, '2fcc06be-16dc-5b45-80fe-2d86ef16496c' AS aid, 'ae73a733-d36b-4300-96a4-b62683b29d49' AS bid, 'el palo' AS lhs, 'Pelo' AS rhs, 'pelo ↔ palo' AS label
UNION ALL
SELECT 'cb9441f6-0eb9-5cc9-8a82-7a795ea15deb' AS rid, '31361a9f-a63c-431b-9563-05aa44ba48c7' AS aid, '7060ac4b-6bd5-576c-82dc-9fb45f71a672' AS bid, 'Sí' AS lhs, 'si' AS rhs, 'si ↔ sí' AS label
UNION ALL
SELECT '9ba086b4-9d41-5876-b122-8ee59fe06f8e' AS rid, '31e47daa-3e4a-4cdb-8ec6-3c1f82b5697d' AS aid, '93b7fedf-b050-5ac4-9ecc-e378a641ad28' AS bid, 'El viaje' AS lhs, 'el traje' AS rhs, 'viaje ↔ traje' AS label
UNION ALL
SELECT '47c625c1-0e2e-570a-9aa7-a86c79136763' AS rid, '3200a384-f0dd-447d-a6fe-042b84750e13' AS aid, '6ee641bb-990a-48bf-96b5-ef0752451bce' AS bid, 'la cama' AS lhs, 'la caja' AS rhs, 'cama ↔ caja' AS label
UNION ALL
SELECT 'fc89b877-edbd-541d-8b67-fcb66c30ade4' AS rid, '3478a58b-41d2-5050-b544-c096a89a09e2' AS aid, '96b77229-0fd7-5ae5-9d38-7211dc185c67' AS bid, 'donde' AS lhs, 'dónde' AS rhs, 'donde ↔ dónde' AS label
UNION ALL
SELECT '0d02976a-8835-574a-bd07-cd9df27af687' AS rid, '353dd549-434c-593c-b638-1f17f342c691' AS aid, 'b5cd672c-0a23-5e72-9d2b-7d507414f47e' AS bid, 'El carro' AS lhs, 'Caro / cara' AS rhs, 'caro ↔ carro' AS label
UNION ALL
SELECT 'e0dfd6ce-6ef4-50d4-bf2e-9da432f35144' AS rid, '359504ec-97f9-451f-8ac8-346f3ebd4015' AS aid, '69fc1d22-a49a-55d6-98be-e08b03bd2fa4' AS bid, 'Recordar' AS lhs, 'acordar' AS rhs, 'recordar ↔ acordar' AS label
UNION ALL
SELECT '5a44582d-f419-57b7-81ed-4f77f96ad7ff' AS rid, '35b250cb-4139-5952-b16f-75b2532f09b1' AS aid, '9d156a27-99bf-55c3-b9d9-e619e519dddb' AS bid, 'la pared' AS lhs, 'el padre' AS rhs, 'pared ↔ padre' AS label
UNION ALL
SELECT '843017d6-3872-5e87-9c53-1055ef499317' AS rid, '38752be6-e615-5236-b7dd-ea4bf4521941' AS aid, 'fde433ec-72da-434d-b241-b83d051d903b' AS bid, 'el huevo' AS lhs, 'Hueco' AS rhs, 'huevo ↔ hueco' AS label
UNION ALL
SELECT 'f39f28f9-3f14-5567-8531-f139e2922a89' AS rid, '39d71a7c-afd1-4cb2-95df-aaab1e9127d5' AS aid, '95c9b54f-ddf5-52cc-8242-aacf11148291' AS bid, 'Cambiar' AS lhs, 'Caminar / Andar' AS rhs, 'cambiar ↔ caminar' AS label
UNION ALL
SELECT '81e5e0bc-973b-5894-ae3f-d9f19508d686' AS rid, '39dd5e55-297f-4602-a63d-0654861d61a3' AS aid, 'fefe5167-4509-4781-b888-59b1825ac0b9' AS bid, 'Sentir' AS lhs, 'sentar' AS rhs, 'sentir ↔ sentar' AS label
UNION ALL
SELECT '28775882-941f-56c1-bf49-3773f5ae42ea' AS rid, '3a732909-c7fa-4aeb-abef-06560038eb36' AS aid, 'a627a986-1270-4f71-aa74-ed589642770c' AS bid, 'la calle' AS lhs, 'La llave' AS rhs, 'calle ↔ llave' AS label
UNION ALL
SELECT 'b2b02a03-76d8-584d-9f6b-c62351fb5858' AS rid, '3bd8a74b-f966-4221-b0e2-4f6cc4605cac' AS aid, 'cc1bcdf5-801d-58da-b869-b9a04227d8c0' AS bid, 'Viento' AS lhs, 'Lento / lenta' AS rhs, 'lento ↔ viento' AS label
UNION ALL
SELECT 'a060c375-4a68-5ea7-bcf5-9929d8393c28' AS rid, '3ca16d94-14d9-420b-96f5-f139edc6f12b' AS aid, '5ef08da4-5b10-5c17-bc85-ecddf476fa1e' AS bid, 'Abrir' AS lhs, 'cubrir' AS rhs, 'abrir ↔ cubrir' AS label
UNION ALL
SELECT '2d14a646-0332-57c4-bc01-98f2ad6e0903' AS rid, '3d437a0c-7f3f-59cb-9338-3ed160dbac2f' AS aid, 'e5ccf801-a543-5b97-bbe4-5ab578d8a0d3' AS bid, 'sonar' AS lhs, 'soñar' AS rhs, 'sonar ↔ soñar' AS label
UNION ALL
SELECT '3d41dfb5-b0fe-5ad9-aea1-2e535c66f28f' AS rid, '3e885ea8-2fb3-5c2f-86b7-c60fe3fd08d8' AS aid, '81728d3d-b1db-5f3c-9625-691fdc3a655e' AS bid, 'el baño' AS lhs, 'El daño' AS rhs, 'baño ↔ daño' AS label
UNION ALL
SELECT 'eac7ccec-9ac6-509e-bf24-67c60980337f' AS rid, '40603d9f-e56b-52ce-884f-e22d2e2bd7e0' AS aid, 'df367bd1-8244-5ad3-a42f-48fb6b3a297f' AS bid, 'El cuarto / cuarta' AS lhs, 'cuatro' AS rhs, 'cuarto ↔ cuatro' AS label
UNION ALL
SELECT 'e790178a-f093-520a-922a-2b491a26aba4' AS rid, '411923f7-38a2-47ea-bbeb-aa101e76a086' AS aid, 'c578af47-7ded-5f63-9675-6c5ccb45a4f4' AS bid, 'hola' AS lhs, 'la ola' AS rhs, 'hola ↔ ola' AS label
UNION ALL
SELECT '8c663648-a9ff-5eb1-ae15-89c7390983a6' AS rid, '42e9b6c9-2ff0-55b3-9270-33542a4c3459' AS aid, '6136814e-fa15-45ee-92d8-f410cb4e08f5' AS bid, 'El brazo' AS lhs, 'Un abrazo' AS rhs, 'brazo ↔ abrazo' AS label
UNION ALL
SELECT 'cb10f7f9-011b-5d3b-83d6-6abe86768682' AS rid, '441d6f22-61bc-456e-aa95-4865fc752334' AS aid, 'fd6fb6c9-6c4f-5b41-98a6-c48bbe7691b4' AS bid, 'Ganar' AS lhs, 'gastar' AS rhs, 'ganar ↔ gastar' AS label
UNION ALL
SELECT '4f85bab0-95eb-53b2-bb57-8e227bf4c107' AS rid, '45a9c2a2-30fd-54a9-9f33-cf59c0bf76d5' AS aid, 'e0c7716a-0f41-4ec5-a673-b2be0cc1064b' AS bid, 'el conejo / la coneja' AS lhs, 'el consejo' AS rhs, 'consejo ↔ conejo' AS label
UNION ALL
SELECT 'ae81bba1-f401-55ec-99f3-34cb4c8d72b7' AS rid, '46c6f1a8-4bbe-4e89-ba40-e92232708539' AS aid, '9fe784a3-5294-424b-87ee-0196d1844001' AS bid, 'Perder' AS lhs, 'Pedir' AS rhs, 'pedir ↔ perder' AS label
UNION ALL
SELECT '75d9776d-deb0-59a9-acb5-959cff88200f' AS rid, '47886a44-b29c-5083-982a-7fde25f12074' AS aid, '66b19eca-871e-46f5-8e58-f58e2b67db91' AS bid, 'prender' AS lhs, 'Aprender' AS rhs, 'aprender ↔ prender' AS label
UNION ALL
SELECT 'ae142a5f-8556-599d-87bd-382424942707' AS rid, '489f6148-0fad-501b-a1db-d63906cbe81a' AS aid, 'ae015ba3-54bf-4953-af96-bff3672ed6e5' AS bid, 'el mono / la mona' AS lhs, 'Mano' AS rhs, 'mano ↔ mono' AS label
UNION ALL
SELECT '79b4a0cc-70c0-59b1-b3d4-14886efe5ae6' AS rid, '48bb97cf-11f0-43d3-b7bb-84d49d780fb7' AS aid, 'f0804100-946b-5eef-8ae9-a2dc325ea8a4' AS bid, 'Olvidar' AS lhs, 'obligar' AS rhs, 'olvidar ↔ obligar' AS label
UNION ALL
SELECT '74f73c3d-bc61-54ef-8002-52a8b46f5670' AS rid, '495e0978-597f-59b4-add0-32bdcbbf3839' AS aid, '9ac9b800-8da0-576d-a6f7-0efd4ea34fb9' AS bid, 'el hombro' AS lhs, 'el hombre' AS rhs, 'hombre ↔ hombro' AS label
UNION ALL
SELECT '6f915556-094f-5975-9894-37ecd0843264' AS rid, '4a577cc9-36a3-467c-b200-26c1524ee6b8' AS aid, 'cf4d3931-5394-549c-b9d1-2be667a3e1fb' AS bid, 'el barco' AS lhs, 'la barca' AS rhs, 'el barco ↔ la barca' AS label
UNION ALL
SELECT 'aadec3c1-feec-53c6-b5bf-bab1f23f288a' AS rid, '4ac4d331-098a-4df5-9ca7-0e3da3e1bee1' AS aid, 'c306e118-2f49-5bf6-9aa8-54512919fd6f' AS bid, 'El punto' AS lhs, 'la punta' AS rhs, 'el punto ↔ la punta' AS label
UNION ALL
SELECT '86ac6d7f-50bf-5a25-84c4-58f7f1ee668f' AS rid, '4afec14f-62e4-5175-8307-58352d52e6b3' AS aid, 'da098261-0601-5a74-8b49-af4be8c023bd' AS bid, 'la oficina' AS lhs, 'la cocina' AS rhs, 'cocina ↔ oficina' AS label
UNION ALL
SELECT 'fbc767f5-b177-5ccf-bb4d-fe24e42d800e' AS rid, '4d0d0c57-27c0-5847-820f-13cc888fd343' AS aid, '8ce07d4e-3246-5184-9824-ac8995584449' AS bid, 'llover' AS lhs, 'llorar' AS rhs, 'llorar ↔ llover' AS label
UNION ALL
SELECT '8589273c-9c01-52eb-9cd0-b189bcbc1367' AS rid, '4d1677df-0b78-4e83-b164-e7c511126b09' AS aid, '4f2ed46d-7c6f-4100-9bf8-dabdd7c4ea5b' AS bid, 'haber' AS lhs, 'A ver' AS rhs, 'haber ↔ a ver' AS label
UNION ALL
SELECT 'cd6ea80a-60e2-58ae-8588-eb71326ff729' AS rid, '4df98086-15ba-54bd-8619-c0e9dffed434' AS aid, 'bfeded00-be66-4cd1-bfd2-76101701b799' AS bid, 'la capa' AS lhs, 'La copa' AS rhs, 'copa ↔ capa' AS label
UNION ALL
SELECT 'f32e1ac3-38b7-57f2-81c1-b0df796c3785' AS rid, '4f620a34-4f96-40b9-8f24-2818628f6d39' AS aid, 'c7747a25-10cd-566c-ae70-cfccab090e30' AS bid, 'Calor' AS lhs, 'El color' AS rhs, 'calor ↔ color' AS label
UNION ALL
SELECT 'b60c0b6f-a64f-599f-9e3a-105d2949fbe3' AS rid, '5016e82c-3d77-581a-85af-218383ef4564' AS aid, 'bc39becf-ee32-5b8a-b350-363069671bab' AS bid, 'vencer' AS lhs, 'vender' AS rhs, 'vender ↔ vencer' AS label
UNION ALL
SELECT '50fa9a32-7b5a-50e4-b420-0d23e8830c83' AS rid, '52055bc7-26e9-51f2-9570-fe71a3cb4304' AS aid, '8f87693c-9fe4-4204-b6bc-3f9103130fe3' AS bid, 'morder' AS lhs, 'Morir' AS rhs, 'morir ↔ morder' AS label
UNION ALL
SELECT '8d64bd30-0ae4-51b4-b071-6f845b7eeb5a' AS rid, '54410c4d-534a-5261-b1eb-c16d699a9d04' AS aid, '836d416e-4d95-43c2-af37-071c751e9d66' AS bid, 'la base' AS lhs, 'el vaso' AS rhs, 'el vaso ↔ la base' AS label
UNION ALL
SELECT '75d19e6a-d172-5f93-81eb-fca4dedf734b' AS rid, '574ea5c9-a18f-5f06-8586-73eed68d8ac8' AS aid, '689bfb1a-d066-5762-89ff-7301471cc06c' AS bid, 'Exigir' AS lhs, 'elegir' AS rhs, 'elegir ↔ exigir' AS label
UNION ALL
SELECT 'fec2bcc6-9c5c-51af-b751-e796363398c8' AS rid, '59e85182-bc90-592c-94b7-287cd26ddf08' AS aid, '9b4febba-574d-4937-97da-c6d5d2cc34e7' AS bid, 'la plata' AS lhs, 'el plato' AS rhs, 'el plato ↔ la plata' AS label
UNION ALL
SELECT '8d3f611f-9fe4-558c-95cf-e152575c63e9' AS rid, '5b055986-7789-514f-ae08-09bef6ca73df' AS aid, '9e5c0d10-b7ff-5298-a99f-bd550b75a643' AS bid, 'el corro' AS lhs, 'el coro' AS rhs, 'coro ↔ corro' AS label
UNION ALL
SELECT '1a027f1e-ceae-5ba0-92e5-8a18c3b511c4' AS rid, '5b0ef967-bd42-4e4c-846a-e9fdcb0adb72' AS aid, 'b34fe0bb-7686-530b-905c-fe5aca6403ac' AS bid, 'Dejar' AS lhs, 'alejar' AS rhs, 'dejar ↔ alejar' AS label
UNION ALL
SELECT '74397873-cd73-5d05-9325-b4c2594666cd' AS rid, '5b647611-64fd-40fd-bf66-856b78a5a41e' AS aid, '6d0ee942-ec4e-5d71-a4c2-a795a2a6839a' AS bid, 'La cuenta' AS lhs, 'el cuento' AS rhs, 'el cuento ↔ la cuenta' AS label
UNION ALL
SELECT 'feb056cf-3817-51c9-a695-53ba4a228938' AS rid, '5d1fda7e-237c-53ed-b72a-5d62e4306c7c' AS aid, '87413583-f272-5b56-82ec-1cd43de6e8ae' AS bid, 'ocupar' AS lhs, 'preocupar' AS rhs, 'ocupar ↔ preocupar' AS label
UNION ALL
SELECT '47e5803b-0541-568b-9074-0f34cc8fc06a' AS rid, '5deb0125-f0f7-47a2-b61e-cbea5e66adb3' AS aid, '616877d7-3489-5937-b16b-7cd8fee03923' AS bid, 'la guerra' AS lhs, 'La tierra' AS rhs, 'guerra ↔ tierra' AS label
UNION ALL
SELECT 'cb934579-a599-5ce6-9dcb-ec1606db188e' AS rid, '5e443392-6ccc-5ee8-93d5-126f09082b8d' AS aid, 'f45d728a-17a0-5842-8587-c0a10c1c0bcd' AS bid, 'la rama' AS lhs, 'el ramo' AS rhs, 'el ramo ↔ la rama' AS label
UNION ALL
SELECT '19818939-5a56-5705-90af-79adaf10c9a7' AS rid, '64776bcb-80c9-5bf1-8db7-0152ef839e62' AS aid, 'e71cc550-9f67-59a8-8371-3639632bd813' AS bid, 'el varón' AS lhs, 'el barón / la baronesa' AS rhs, 'barón ↔ varón' AS label
UNION ALL
SELECT 'da38ae7b-bb3e-5a5a-8dc4-87d0337a6f26' AS rid, '65bb7694-d68b-4cb0-8a1d-983092791854' AS aid, 'b27fbdf0-1089-5417-9b12-94503b06619e' AS bid, 'quedar' AS lhs, 'quitar' AS rhs, 'quedar ↔ quitar' AS label
UNION ALL
SELECT 'ef5923ab-efcd-5ca8-ba93-3646de95a272' AS rid, '678074dd-ceec-4e0b-a14a-334536a28000' AS aid, 'f1ec6126-a2a1-438c-aabf-dc0af11acbd1' AS bid, 'Forma' AS lhs, 'la firma' AS rhs, 'forma ↔ firma' AS label
UNION ALL
SELECT 'e6e6e970-a561-5afe-990c-399018ef0a55' AS rid, '69a4e23c-f554-5796-964d-824066607393' AS aid, '8e03585f-a509-510f-81a6-d971a3b2654d' AS bid, 'el papá' AS lhs, 'el papa / la papa' AS rhs, 'papa ↔ papá' AS label
UNION ALL
SELECT '1d9cf23f-89a8-5dac-aa1a-a7f0b74ed657' AS rid, '6c25e224-ebfc-4155-b5f6-67c54032b64e' AS aid, '9335442f-fd84-46b6-a947-6aaefa913142' AS bid, 'Contar' AS lhs, 'cantar' AS rhs, 'contar ↔ cantar' AS label
UNION ALL
SELECT '6361b1cb-fde2-544a-bd52-10d15931eb82' AS rid, '713b9c8d-cc83-4a58-a896-081db744ef7d' AS aid, 'a16a06a7-50f3-4098-bbef-e7d81087d81a' AS bid, 'Creer' AS lhs, 'Querer' AS rhs, 'querer ↔ creer' AS label
UNION ALL
SELECT '827357e5-0ff6-513d-9599-a7a3f74c17cb' AS rid, '713b9c8d-cc83-4a58-a896-081db744ef7d' AS aid, 'c0de200d-2764-4999-ac41-1f27ca0bea19' AS bid, 'Creer' AS lhs, 'Crear' AS rhs, 'creer ↔ crear' AS label
UNION ALL
SELECT '8326ba9f-c782-5854-b877-d0289a8692aa' AS rid, '71fb6872-6795-493a-a396-a8e41578d2db' AS aid, 'cba74904-3ac1-45a0-a3f0-82d7450aed0d' AS bid, 'Pasar' AS lhs, 'Poner' AS rhs, 'poner ↔ pasar' AS label
UNION ALL
SELECT 'fd01bee1-49b0-5fe3-a20f-94eb9de1a7ab' AS rid, '73b09800-28ce-4d3e-954e-9d5cbd31f078' AS aid, '861d250c-fe3b-49b3-a287-b2356bd1d0d0' AS bid, 'Premio' AS lhs, 'el precio' AS rhs, 'precio ↔ premio' AS label
UNION ALL
SELECT 'fe93a8eb-ccda-5fce-836f-f1211a2b6069' AS rid, '742b7fdd-b00d-4ac0-bcd1-8f1991f4008e' AS aid, 'ae73a733-d36b-4300-96a4-b62683b29d49' AS bid, 'Pero' AS lhs, 'Pelo' AS rhs, 'pelo ↔ pero' AS label
UNION ALL
SELECT '68f73ece-99ac-5144-88fe-0b73f00fa8e0' AS rid, '742ddaf5-8ccd-5af0-8cb9-99b250b99f9c' AS aid, '7e7868e7-683b-416c-a57c-022463fe8a38' AS bid, 'La parte' AS lhs, 'el arte' AS rhs, 'parte ↔ arte' AS label
UNION ALL
SELECT 'cd2f6f94-e7e0-5f4c-96ec-89bfa08f30dc' AS rid, '74a26ed0-8623-519c-8555-bf84b4cb4cf8' AS aid, '8d16efff-5ed7-4675-a818-1b2488254464' AS bid, 'explorar' AS lhs, 'Explicar' AS rhs, 'explicar ↔ explorar' AS label
UNION ALL
SELECT '4499a5bb-a2a6-5ae4-b0d1-c409e39e7f67' AS rid, '76cbd2c5-b025-4893-8acc-4ae0c708e954' AS aid, 'd8e15f5a-5415-442b-b3cc-c68eaeae4c4c' AS bid, 'el sello' AS lhs, 'Silla' AS rhs, 'silla ↔ sello' AS label
UNION ALL
SELECT 'f92a3d36-438b-5139-8fc0-0ae5588a8e7c' AS rid, '786b41e9-d766-5bba-8ca5-71e976b6c81a' AS aid, 'a7643cf9-4b58-4359-8f0d-74052a225b20' AS bid, 'Bajar' AS lhs, 'Buscar' AS rhs, 'buscar ↔ bajar' AS label
UNION ALL
SELECT '49985049-5eab-509c-a685-d755c1bcc0a0' AS rid, '7c6d1467-511c-5455-a0fe-055103ca1370' AS aid, '8fc1f8c2-b080-48b7-b616-442ea0acb1e3' AS bid, 'Encender' AS lhs, 'Entender' AS rhs, 'encender ↔ entender' AS label
UNION ALL
SELECT '7ef89419-ea10-577e-aba3-37fe16b8ba0a' AS rid, '7eedf2f3-78f1-53b9-b066-21a9d6b35c71' AS aid, 'dbe32425-6886-53d9-a32f-0960ec3f7fbf' AS bid, 'la piel' AS lhs, 'el pie' AS rhs, 'piel ↔ pie' AS label
UNION ALL
SELECT '18b6619c-e85b-5d6b-bc0a-edb3a187dd85' AS rid, '8098b4fe-60d8-583f-9894-c6ffbb8a9608' AS aid, 'dd047070-a0f7-42d2-b23a-f6828f0f55dd' AS bid, 'enfrentar' AS lhs, 'Encontrar' AS rhs, 'encontrar ↔ enfrentar' AS label
UNION ALL
SELECT '466b0e43-9436-51c9-b7ba-55adc5dbf6af' AS rid, '809e335d-64c9-444c-852d-fba2957f454c' AS aid, 'fb2e8e2d-02f8-56de-9374-d7cd155c4244' AS bid, 'Conocer' AS lhs, 'conducir' AS rhs, 'conducir ↔ conocer' AS label
UNION ALL
SELECT 'd6b65c17-4b39-5a3e-9d9b-9370c781ef8f' AS rid, '8430c50e-abad-504a-a653-b93a3a978a44' AS aid, 'a0b8a44f-2527-53da-9aac-ac99f60c4650' AS bid, 'medio / media' AS lhs, 'El miedo' AS rhs, 'miedo ↔ medio' AS label
UNION ALL
SELECT '643ac558-905d-5ad0-9cbd-e3fbd2fb6435' AS rid, '8608c023-9b05-41be-be9e-6bf37a0808f9' AS aid, 'c516c941-e578-49cc-bc4b-be10f296a365' AS bid, 'Saber' AS lhs, 'Subir' AS rhs, 'subir ↔ saber' AS label
UNION ALL
SELECT '6f440c96-d0ea-534a-98a8-47c1cd097057' AS rid, '882564bc-3f2f-5a07-b831-7ee203be0839' AS aid, '8fd6817d-1572-4ade-afe9-7a8e66e98d40' AS bid, 'imitar' AS lhs, 'Intentar' AS rhs, 'intentar ↔ imitar' AS label
UNION ALL
SELECT '16900e23-c245-5c06-986f-7a83b1bfb6c5' AS rid, '8a25302d-496a-423d-8829-2cf8c781aec4' AS aid, 'df0b4cdc-0d3a-57f5-935c-b17357651220' AS bid, 'el pescado' AS lhs, 'el pecado' AS rhs, 'pescado ↔ pecado' AS label
UNION ALL
SELECT '9c9caf4f-19be-5662-b3a9-fed9e7823a43' AS rid, '8d042476-db82-553d-b7ab-59d5f9d8d2e3' AS aid, 'b346ca72-20a3-5198-a806-0d749a27cb6e' AS bid, 'Recoger' AS lhs, 'coger' AS rhs, 'coger ↔ recoger' AS label
UNION ALL
SELECT '31ef847d-b98d-5af3-a5f8-57d1ff52d0ae' AS rid, '8f2bb0ef-222d-4e1d-a195-8861f2143dc7' AS aid, 'e070b7ec-83da-451d-a1ed-3ad785f8fc7d' AS bid, 'La prueba' AS lhs, 'el pueblo' AS rhs, 'pueblo ↔ prueba' AS label
UNION ALL
SELECT '6d2e63bd-0d4e-59bd-97d3-7cab61cf4b7c' AS rid, '9203cbb4-fb6a-4f12-afc4-90415c106572' AS aid, 'ab13ffbf-24c1-59f2-917b-79a70d7caa76' AS bid, 'señalar' AS lhs, 'enseñar' AS rhs, 'enseñar ↔ señalar' AS label
UNION ALL
SELECT '46ee35b4-0b49-59e8-8d0a-92f154b14ee3' AS rid, '95ed0250-5455-5245-b075-d1356dc76642' AS aid, 'a437d2b7-29c2-596c-8168-28d78aabade3' AS bid, 'cual' AS lhs, 'cuál' AS rhs, 'cual ↔ cuál' AS label
UNION ALL
SELECT 'fb00e9c0-659c-55ec-907f-47a29c96e297' AS rid, '98e95f1a-7aa6-4367-8c46-cef405f17cca' AS aid, 'a8f1d020-1e62-4638-ae0a-7e4251ea4ed2' AS bid, 'qué' AS lhs, 'que' AS rhs, 'que ↔ qué' AS label
UNION ALL
SELECT 'b909e5fa-ad25-5a81-9f3c-ca410cac1ca9' AS rid, '99f647a2-72c0-5a09-8996-4a1c477379c9' AS aid, 'aeead18d-3ec3-461e-a50c-f16ad1971bad' AS bid, 'nueve' AS lhs, 'Nube' AS rhs, 'nube ↔ nueve' AS label
UNION ALL
SELECT 'f13ac35c-6933-54e1-a1e5-2ca06bd921b3' AS rid, '9ac9b800-8da0-576d-a6f7-0efd4ea34fb9' AS aid, 'd0251c38-a28e-569c-b64a-8d5c2f7aa021' AS bid, 'el hombre' AS lhs, 'el hambre' AS rhs, 'hombre ↔ hambre' AS label
UNION ALL
SELECT '2804c67b-50ff-5aad-9319-f51c0af91ce5' AS rid, 'a11ce56f-aa3e-5116-8901-9d71c2fd8311' AS aid, 'e827aea0-01ed-4ad8-a193-835042e32f5f' AS bid, 'la mesa' AS lhs, 'misa' AS rhs, 'mesa ↔ misa' AS label
UNION ALL
SELECT '10737dcf-64a9-5b4f-a329-9d14b0bc289b' AS rid, 'a59b07eb-9902-43b6-b625-c1d51a1817ae' AS aid, 'fb5f0e44-c3fc-5d7b-a284-42b6b345de4d' AS bid, 'Pagar' AS lhs, 'apagar' AS rhs, 'apagar ↔ pagar' AS label
UNION ALL
SELECT '9118ede3-252e-549a-b51c-ebb3d89be660' AS rid, 'a66241c1-5bf4-4500-8d71-8f3c6be533b3' AS aid, 'f278a1ab-7a31-4b46-b7b7-6b3f49933595' AS bid, 'llegar' AS lhs, 'Llevar' AS rhs, 'llevar ↔ llegar' AS label
UNION ALL
SELECT 'a5a96a29-2dcc-5bf9-9721-807584a97359' AS rid, 'abc14b32-96ae-5e09-83db-47f47cac19cc' AS aid, 'c5328d20-5342-5b19-a21d-1c5d1c0fbe29' AS bid, 'la hoja' AS lhs, 'El ojo' AS rhs, 'hoja ↔ ojo' AS label
UNION ALL
SELECT '3ce3aa6b-4ce6-5a36-ac8f-2f789c61e5fb' AS rid, 'b030335c-7438-5435-a350-9f567422d51d' AS aid, 'ed19b16f-da76-562a-b05a-5bed4f34eed6' AS bid, 'la onda' AS lhs, 'hondo / honda' AS rhs, 'honda ↔ onda' AS label
UNION ALL
SELECT '7e886f26-779c-533f-8360-045f56c2a505' AS rid, 'b412041a-88b9-5cb1-a1f7-b7eb014f27c9' AS aid, 'd3c4a1e8-8503-5bd7-8d76-04c272a77471' AS bid, 'Aprobar' AS lhs, 'Probar' AS rhs, 'probar ↔ aprobar' AS label
UNION ALL
SELECT 'dcb19273-8040-545e-91cf-f93b5643ece8' AS rid, 'b9cc3f07-562d-49f1-af09-95d9d1305caf' AS aid, 'd92b4589-3f9a-4b35-a8e6-7c514beaa5d8' AS bid, 'la muerte' AS lhs, 'la suerte' AS rhs, 'suerte ↔ muerte' AS label
UNION ALL
SELECT '86165be2-a02a-52e9-9f89-b6d3ebe63592' AS rid, 'ba57e059-9d80-4cad-9da3-6852a0ce53ea' AS aid, 'cf9ddd43-2eb1-4854-a862-998a79ff80ba' AS bid, 'Escribir' AS lhs, 'Recibir' AS rhs, 'recibir ↔ escribir' AS label
UNION ALL
SELECT 'd361bb0a-a51e-5441-ae7a-fbf57635f6c4' AS rid, 'bb711818-0e38-5de3-a718-dbfd70a3f368' AS aid, 'dacc98c0-ff57-5974-9ac3-f2f424820efa' AS bid, 'quien' AS lhs, 'quién' AS rhs, 'quien ↔ quién' AS label
UNION ALL
SELECT '365b88fc-8bd3-5b50-9304-ee879b32a2c3' AS rid, 'c14ffcf4-3e26-43d1-8062-8900ae595db7' AS aid, 'cba74904-3ac1-45a0-a3f0-82d7450aed0d' AS bid, 'Poder' AS lhs, 'Poner' AS rhs, 'poder ↔ poner' AS label
UNION ALL
SELECT 'a7a546a8-9e1e-50f7-b610-7c054d63d897' AS rid, 'd289f107-ed6b-5b05-9eab-a9108c3a95a8' AS aid, 'fe336637-d416-5798-ab77-278349abe5ac' AS bid, 'votar' AS lhs, 'botar' AS rhs, 'votar ↔ botar' AS label
UNION ALL
SELECT 'fc9a0d82-3a97-501f-ac70-9e8542978a3f' AS rid, 'd3224d5f-78bc-55fb-a9f0-6209e4651cab' AS aid, 'e4983f4c-63c7-41d6-86d1-5ccef7d8a1a3' AS bid, 'el marco' AS lhs, 'Marzo' AS rhs, 'marzo ↔ marco' AS label
UNION ALL
SELECT '41b5bfca-4d19-5a9a-a3f1-c73159b7a595' AS rid, 'd64b463c-9bcc-5c99-aab9-59c6870162bc' AS aid, 'edf90e39-8ed4-5f36-aa90-9ffcfeb8cb53' AS bid, 'el modo' AS lhs, 'la moda' AS rhs, 'el modo ↔ la moda' AS label
) p
JOIN concepts a ON a.public_id=p.aid AND a.owner_user_id IS NULL AND a.active=1
JOIN concepts b ON b.public_id=p.bid AND b.owner_user_id IS NULL AND b.active=1
WHERE EXISTS (SELECT 1 FROM contents WHERE concept_id=a.id AND language_code='es' AND HEX(content_text)=HEX(p.lhs))
AND EXISTS (SELECT 1 FROM contents WHERE concept_id=b.id AND language_code='es' AND HEX(content_text)=HEX(p.rhs))
AND NOT EXISTS (
 SELECT 1 FROM concept_relations r WHERE r.owner_user_id IS NULL
 AND r.relation_type IN ('CONTRAST','SYNONYM','ANTONYM')
 AND ((r.source_concept_id=a.id AND r.target_concept_id=b.id)
 OR (r.source_concept_id=b.id AND r.target_concept_id=a.id))
);
