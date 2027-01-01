# Changelog

## [4.2.0](https://github.com/krevindiou/bagheera/compare/v4.1.0...v4.2.0) (2027-01-01)


### Features

* **api:** let an operator restrict sign-up to listed addresses and domains ([487e91c](https://github.com/krevindiou/bagheera/commit/487e91cb051b1bfb51541ebd0098b8fe9e0e2386))
* default a new account's currency from the member's country ([53b9166](https://github.com/krevindiou/bagheera/commit/53b9166af256ba5b86c0399401212e898c221325))
* **import:** read CSV statements through a column mapping ([bf149c3](https://github.com/krevindiou/bagheera/commit/bf149c3d577be41294376167358ec79745cba50d))
* spare members whose single passkey is synced from the passkey nudge ([18146ad](https://github.com/krevindiou/bagheera/commit/18146ade14b92e731157b2ae528bed49530b93ee))
* **web:** let the public preview's balance line fill its chart, mark where it ends ([7f404e3](https://github.com/krevindiou/bagheera/commit/7f404e32527d5bb0609b417490c6e991952d0814))
* **web:** nudge members with a single passkey to add a second one ([420b6e3](https://github.com/krevindiou/bagheera/commit/420b6e32d668119d235aa6c65555e42afbb5f879))
* **web:** put the GitHub icon on the public pages' source link ([93cb336](https://github.com/krevindiou/bagheera/commit/93cb336d079efe463f76b86fd794c81c39312695))
* **web:** show a check mark on reconciled operations ([161aa0c](https://github.com/krevindiou/bagheera/commit/161aa0cfc024ee063c424a6f9305e6e50c5c207e))
* **web:** show a joint account, not a card, in the public preview ([b2f6ef4](https://github.com/krevindiou/bagheera/commit/b2f6ef45d5f7fd3a9a435e3d51b60128d5a80ca5))


### Bug Fixes

* **api:** accept null notes and reconciled on a new operation ([4b8731b](https://github.com/krevindiou/bagheera/commit/4b8731b067bbd99aee90b01d9b93c0e0c8eeb963))
* **api:** clear a transfer mirror's category when its side changes ([da712e2](https://github.com/krevindiou/bagheera/commit/da712e206adba5a69b7ddde9c881fc7bee7d9504))
* **api:** clear a transfer's bank marks when it moves to another account ([82dad65](https://github.com/krevindiou/bagheera/commit/82dad65a745d436702efbaa3f31938d4bf465ea7))
* **api:** clear both sides of a transfer when an account or bank is deleted ([947941e](https://github.com/krevindiou/bagheera/commit/947941e9cfdc4a765e4d6f956504ead925b504ce))
* **api:** date an account's opening balance on the member's day ([c73bdf6](https://github.com/krevindiou/bagheera/commit/c73bdf6f3303f672311adc8d5ccb66978574abdf))
* **api:** do not hold a passkey registration up on its alert email ([e4b89ab](https://github.com/krevindiou/bagheera/commit/e4b89ab1c06488d0b3a53f8f906edb9a16bc675b))
* **api:** leave opening balances out of the dashboard's month flows ([cc43c05](https://github.com/krevindiou/bagheera/commit/cc43c050686d96c567835032a0fbf8d10299fc47))
* **api:** list passkeys oldest first ([8a03238](https://github.com/krevindiou/bagheera/commit/8a0323870bdb8013bf43aba67ee6409700de43c7))
* **api:** translate the footer of the emails ([3fd5ef2](https://github.com/krevindiou/bagheera/commit/3fd5ef28946c62f4afaddf35856dbd51b2bc1b37))
* **deps:** clear the advisories on glob, minimatch and grpc-js ([622b898](https://github.com/krevindiou/bagheera/commit/622b89818f9c0b52761f23f2146e289cefaf1282))
* **deps:** override js-yaml to 4.3.3 ([45fa082](https://github.com/krevindiou/bagheera/commit/45fa08233049278e02ba28b9e76e749537f404bd))
* **import:** bound the CSV reader's loop by the file size limit ([39a0097](https://github.com/krevindiou/bagheera/commit/39a0097c6a2210ce551ffa6b509936709b0d5230))
* **import:** check the CSV text against a literal size bound ([67fef7f](https://github.com/krevindiou/bagheera/commit/67fef7f5d7137ef328a79cf78963032e82b8d4da))
* **operations:** include subcategories when searching by a parent category ([7af0c1f](https://github.com/krevindiou/bagheera/commit/7af0c1fff1242d0ac45d18dc1b159d3ed9bd082b))
* **web:** ask again when the member read after sign-in gets no answer ([c3fd738](https://github.com/krevindiou/bagheera/commit/c3fd73864b99564446047d2c4f8d9f8b9f549404))
* **web:** clear a report's custom dates when its range changes ([e292801](https://github.com/krevindiou/bagheera/commit/e2928017554dcd3a0ef1ab9143bb7252ddca4700))
* **web:** count the rows an import batch choice reached once ([e0fe3dd](https://github.com/krevindiou/bagheera/commit/e0fe3ddc4296ec10e4c666f6be90e89f8ed9fd6d))
* **web:** drop a passkey already removed elsewhere from the list ([d30619a](https://github.com/krevindiou/bagheera/commit/d30619adb39fad5e52732a01b4b776f1ca2688a0))
* **web:** drop a report's old figures once it is edited ([90d0397](https://github.com/krevindiou/bagheera/commit/90d0397e54bdc1530e15a4e565c6adf40a6f8522))
* **web:** guess current currencies for Bulgaria, Curaçao, Sint Maarten, Zimbabwe ([c730e3a](https://github.com/krevindiou/bagheera/commit/c730e3adaf9abf4b2017fcaa92a2d303922237bb))
* **web:** highlight Reports while creating or editing a report ([d6d485c](https://github.com/krevindiou/bagheera/commit/d6d485cb99ac9291dd9d7e053b97de7c439c28e8))
* **web:** keep a picked category when the third party matches ([867472e](https://github.com/krevindiou/bagheera/commit/867472eccefae1f56096fdb301c0475aeb10a4e1))
* **web:** keep the account's name in the title across pages ([5dd26ae](https://github.com/krevindiou/bagheera/commit/5dd26ae390f53001bbd50ff560885ae70af1e956))
* **web:** keep the filter bar usable while a search is cleared ([1167b6b](https://github.com/krevindiou/bagheera/commit/1167b6bf7da611f2ec4c4c10e0c143464ce0bc5f))
* **web:** keep the page when a language cannot be loaded ([08678fe](https://github.com/krevindiou/bagheera/commit/08678fe2965022c992696d966d0dc6ada8c0084b))
* **web:** keep the query and hash when switching language ([b2fde6f](https://github.com/krevindiou/bagheera/commit/b2fde6f6dcde47779821d707627b1d6e177f5ff8))
* **web:** keep the refresh notice through unrelated successes ([c283560](https://github.com/krevindiou/bagheera/commit/c283560188e1611a30846b3649e1c3251b7cc089))
* **web:** keep what is on screen when a refresh fails ([21e9aed](https://github.com/krevindiou/bagheera/commit/21e9aedd615dd4246538b60394e088c093e9f4ff))
* **web:** leave the page alone once an import's confirmation is outdated ([345aefb](https://github.com/krevindiou/bagheera/commit/345aefb09faed8b9f8cd6d3903b114486809cbd1))
* **web:** let a report be saved after its breakdown limit was emptied ([014ff1a](https://github.com/krevindiou/bagheera/commit/014ff1a75a149e5ba0bae52b190ea1ffdadb93a1))
* **web:** load the page in full when its files are gone ([5ca9862](https://github.com/krevindiou/bagheera/commit/5ca98623670fe53099b6fcca77eb75bbb217fd77))
* **web:** map every sign-up country to a currency ([0a1b45b](https://github.com/krevindiou/bagheera/commit/0a1b45b48ae4b83385e83ad53dd78e0a8f37c46c))
* **web:** never show filtered operations without their filter ([3c1260c](https://github.com/krevindiou/bagheera/commit/3c1260c1e3aeb9f3a90f39a580c6c83f7876dfb9))
* **web:** offer no transfer to an account whose bank is unknown ([432dfbb](https://github.com/krevindiou/bagheera/commit/432dfbb6508991170025ae6ff5a7e35dfbb47731))
* **web:** open another report's operations on page 1 ([b7145b2](https://github.com/krevindiou/bagheera/commit/b7145b2b5bffd976ad5d0002e6c47f4a944594a6))
* **web:** read the search panel's amounts in the app's locale ([7e4d703](https://github.com/krevindiou/bagheera/commit/7e4d703078bb1376a318079f787694e9a4b577e9))
* **web:** read Windows-1252 files on the CSV mapping step ([e9b6dd0](https://github.com/krevindiou/bagheera/commit/e9b6dd07ec01d8bfca572d151e0be8ac88060d97))
* **web:** refresh reports and transfer accounts after an operation ([93befdc](https://github.com/krevindiou/bagheera/commit/93befdc39f50a2049fa03bdc65860f4904d44797))
* **web:** refresh the upcoming schedulers after deleting an account or a bank ([be48ff9](https://github.com/krevindiou/bagheera/commit/be48ff92f98456f5a92d01eba21dc7f5891c80bb))
* **web:** reload when a language's catalog is gone after a deploy ([ad1006e](https://github.com/krevindiou/bagheera/commit/ad1006e384d5e6dbaabcb7a4820e21aebea79b5d))
* **web:** restore an account's list page on Back ([4d4bfa4](https://github.com/krevindiou/bagheera/commit/4d4bfa4b7023f4da3ff02bc592f3809b6131e646))
* **web:** save an edited operation on its own account ([2b84b79](https://github.com/krevindiou/bagheera/commit/2b84b79ce0b1c6f1f5ce3bcee25a61c7a5e5e9b5))
* **web:** say when a page could not be refreshed ([29ef515](https://github.com/krevindiou/bagheera/commit/29ef51588ae1acd816a62e5ed245e481bf8002f9))
* **web:** search on the second amount when the first is empty ([c14bee4](https://github.com/krevindiou/bagheera/commit/c14bee42fdcf5e7d0d980ef24290286879e649bf))
* **web:** show debits with a true minus sign everywhere ([bff85b4](https://github.com/krevindiou/bagheera/commit/bff85b443a64def5117b7dbf413b73ac41502d88))
* **web:** show the refresh notice only while data is stale ([4a55ce4](https://github.com/krevindiou/bagheera/commit/4a55ce4adf771fc32b8628a875383d574e4085ed))

## [4.1.0](https://github.com/krevindiou/bagheera/compare/v4.0.0...v4.1.0) (2026-12-24)


### Features

* **api:** export a member's operations to CSV ([106b3e1](https://github.com/krevindiou/bagheera/commit/106b3e10d12ede8168905f11c3f3f5994899e0ee))
* **api:** let a member delete their own account ([7ba1ec1](https://github.com/krevindiou/bagheera/commit/7ba1ec1d6cf5bc17ba2bc179fd9e521525b81974))
* **api:** store a bank logo as a WebP or PNG data URI ([60fa32e](https://github.com/krevindiou/bagheera/commit/60fa32e4591bb4689268bf58569173cb233e6b74))
* **web:** add a Delete my account section to the Data settings ([25fb251](https://github.com/krevindiou/bagheera/commit/25fb2510ee07a107f7825dbdd5f893606c374f12))
* **web:** call it Delete all my data, warn in bold to export first ([12fbe51](https://github.com/krevindiou/bagheera/commit/12fbe515b56c343f8852ed08e8fed3b0adb6192f))
* **web:** export operations from a "My data" settings tab ([6d7d68f](https://github.com/krevindiou/bagheera/commit/6d7d68f469050454176e1ea8e53d5350dfc7b0fa))
* **web:** link the GitHub repository from the public pages ([72a0d4d](https://github.com/krevindiou/bagheera/commit/72a0d4d91a64557fe2f04dd759c20450df0ea303))
* **web:** link the instance's privacy policy and legal notice ([f7615f3](https://github.com/krevindiou/bagheera/commit/f7615f3ef644f9e05ea8ae90f376df8168578ff1))
* **web:** list banks and accounts busiest first everywhere ([7c47346](https://github.com/krevindiou/bagheera/commit/7c4734651d7706b349a37080e6a97bf3b0ebcdaf))
* **web:** make the app installable on a phone's home screen ([6d28217](https://github.com/krevindiou/bagheera/commit/6d28217e0e804ed8447e2988af5ed2dc99f52663))
* **web:** open the busiest account from Operations by default ([1534d88](https://github.com/krevindiou/bagheera/commit/1534d88471d268a5f599ef263b1ece33604aebd1))
* **web:** pick, resize and show a bank logo ([da0e6b9](https://github.com/krevindiou/bagheera/commit/da0e6b9ce4f5c0c644a6ffdc3212327a3e0880cb))
* **web:** show the bank's logo above its account tabs ([02cd250](https://github.com/krevindiou/bagheera/commit/02cd250deb179632606719c6655afcf3b50f9a42))
* **web:** type to filter every category picker ([c5035f2](https://github.com/krevindiou/bagheera/commit/c5035f2394665393214f10d8cb4234c068a6f57a))


### Bug Fixes

* **api:** bound what held import statements take in Valkey ([551594e](https://github.com/krevindiou/bagheera/commit/551594e9fd7c13bcdb68addef3fa4b518363007a))
* **api:** cap how many operations a member can record ([32b10aa](https://github.com/krevindiou/bagheera/commit/32b10aac3f1a0c952a8a5073708298e45a5b3e0f))
* **api:** cap the sign-up mail one source can ask for each day ([874295f](https://github.com/krevindiou/bagheera/commit/874295fca433758e5adbad51b180b5c02bdef13d))
* **api:** free a deleted member's other sessions before ending this one ([9c340ce](https://github.com/krevindiou/bagheera/commit/9c340ceb4b22680e657c9c6a98368ef8ef471d0e))
* **api:** keep a refreshed import hold counted, and skip the quota when nothing is due ([d5f1062](https://github.com/krevindiou/bagheera/commit/d5f106243607884b36eabb2f6a5277e3b6c8d89f))
* **api:** negate an export debit as a plain number ([2e78947](https://github.com/krevindiou/bagheera/commit/2e78947afe7fa3484ea69bda2026caabd7ae3e05))
* **api:** stream the export through pipeline ([f2301f2](https://github.com/krevindiou/bagheera/commit/f2301f2b4bbe07099bbe2dd2b0d27a8d77e28706))
* **deploy:** let the production settings live outside the checkout ([a6314c2](https://github.com/krevindiou/bagheera/commit/a6314c285c053350cd032a035c9e630b0db1cf52))
* **docker:** let the e2e container's pnpm install run ([46dd203](https://github.com/krevindiou/bagheera/commit/46dd203e0a7ee3e63e620c04e4e0b6a50b941349))
* name label corrections among the erased data, align the API message ([31d3152](https://github.com/krevindiou/bagheera/commit/31d3152b223e0dc3e0d2b5923be006334c086cf5))
* name the import fingerprints CRYPTO_KEYS keys, and let an import adding nothing through the quota ([55dd6f5](https://github.com/krevindiou/bagheera/commit/55dd6f5642760df257051ff6ffefc5f62340b05a))
* **web:** announce a category search that matches nothing ([e452436](https://github.com/krevindiou/bagheera/commit/e45243603654b9ac67da0c8f7ebd8ca7840fafc7))
* **web:** announce a checkbox filter that matches no category ([a17c191](https://github.com/krevindiou/bagheera/commit/a17c19192285deec788e4e9ebd94c12a73725af0))
* **web:** export the date range as submitted ([78f163a](https://github.com/krevindiou/bagheera/commit/78f163a5b6658211c5c2b79f7ab496a827db3ae3))
* **web:** free the export's blob URL only after the download ([9d498d9](https://github.com/krevindiou/bagheera/commit/9d498d9f3a81517a987cb1d9659c3c3c8507be3b))
* **web:** keep the category field's text and caret visible in Firefox ([bb88de2](https://github.com/krevindiou/bagheera/commit/bb88de2310048b2706823a6944b30ca2dae6a7a3))
* **web:** keep the category list above a phone's keyboard ([da57ca3](https://github.com/krevindiou/bagheera/commit/da57ca3b5eedbc95f96ac4f82a21ff2918458d5c))
* **web:** keep the category list on screen and scope e2e options to it ([9517c34](https://github.com/krevindiou/bagheera/commit/9517c34c586814dd0cec7100e8b8c46798628e54))
* **web:** keep the checkbox list's last row flush with its bottom ([231c2ed](https://github.com/krevindiou/bagheera/commit/231c2ed64630f8874365950abb5207887672a1a4))
* **web:** make a bank's logo optional in the Bank type ([da80c80](https://github.com/krevindiou/bagheera/commit/da80c8035ec3220f3b9eaebacbe39d6e82ca97c8))
* **web:** measure the category list once it is shown ([32c1c20](https://github.com/krevindiou/bagheera/commit/32c1c206c0a89086ad2bc587474892e1dce45760))
* **web:** move the checkbox list's status out of the list ([d5c6512](https://github.com/krevindiou/bagheera/commit/d5c6512640a6a561bee5a720d5b22556c3f89e7d))
* **web:** never pick a category the member did not aim at ([f08dc23](https://github.com/krevindiou/bagheera/commit/f08dc23fcb04941ace36c631387b424ec7b8a01e))
* **web:** open the category list on the roomier side, cut to its room ([3624b45](https://github.com/krevindiou/bagheera/commit/3624b4515b3ab033fcef8621b652120fdc5333dc))
* **web:** reach the category field from its callers' scoped styles ([6bf6c28](https://github.com/krevindiou/bagheera/commit/6bf6c2897e6feffe110ffc5ef3ff96faa1031c06))
* **web:** regenerate the api client, drop a parameter property ([e2b5b2b](https://github.com/krevindiou/bagheera/commit/e2b5b2b026cc2ea0819ee2370cf5395f0b27357b))
* **web:** satisfy vue-tsc and eslint on the category combobox ([a8790d4](https://github.com/krevindiou/bagheera/commit/a8790d432f0bd2b7b7d8a9f762c5c3e561d5a3f7))
* **web:** select the category label after WebKit places the caret ([ff003be](https://github.com/krevindiou/bagheera/commit/ff003be5c21820afc095a9bffe9defe2e8454a2e))
* **web:** stop re-encoding a PNG logo, test the resize ([28c15e8](https://github.com/krevindiou/bagheera/commit/28c15e86e183a6403bcdb11ffc44acab8f7b6346))
* **web:** treat an account's usage as optional like its balances ([4b76060](https://github.com/krevindiou/bagheera/commit/4b7606078c8472a2ebc797a15c2aefa72905f8ae))


### Performance Improvements

* **api:** let an export page skip the days already written ([af2163b](https://github.com/krevindiou/bagheera/commit/af2163b5134f8fc80bd3273b87986e05c388c060))
* **api:** skip a member's catch-up once they are at the operation quota ([63a9269](https://github.com/krevindiou/bagheera/commit/63a92691070d9ea5bc34c22de99d4ebb5da53ea8))
* **api:** stop a member's catch-up at the first scheduler the quota cuts short ([105455b](https://github.com/krevindiou/bagheera/commit/105455b4401f7ac502768ea39a309d1e46b968da))

## [4.0.0](https://github.com/krevindiou/bagheera/compare/v3.1.0...v4.0.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* **reports:** existing reports are deleted on purpose, since they do not map onto the new model. The previous release may error on report pages during the deploy, between the migration and the new release going live.

### Features

* **api:** add free tags to operations ([1ad01e8](https://github.com/krevindiou/bagheera/commit/1ad01e890c5c3bdf30f52c73b9d7f8b5ad3f2099))
* **api:** batch update and unreconcile operations ([dc8fbda](https://github.com/krevindiou/bagheera/commit/dc8fbda36d461b204f29ea8ce9686c865e20c8ca))
* **api:** filter reports by operation tags ([73666db](https://github.com/krevindiou/bagheera/commit/73666db0f474505c5a4f3d12e8e792c90e458542))
* **api:** richer English demo data over 30 months, with reports ([a36d21a](https://github.com/krevindiou/bagheera/commit/a36d21a3af2ebbc081f557eb6ca06e72e069db1f))
* **api:** seed worktree databases with demo data and the shared dev passkey ([8bd2d81](https://github.com/krevindiou/bagheera/commit/8bd2d816d16251570020137047388c5c61210262))
* bind a worktree to one Claude session and let it fix failing checks ([eca39dd](https://github.com/krevindiou/bagheera/commit/eca39dd86ea544517850fe2a53fc64fa4ab1b0c3))
* **dashboard:** carry each homepage report's result ([9cfb11d](https://github.com/krevindiou/bagheera/commit/9cfb11df81914219ea772568be34efd59c52c34f))
* **dashboard:** group the accounts overview into per-bank blocks ([e651fc8](https://github.com/krevindiou/bagheera/commit/e651fc882a85490ea96fff65f09012530ac5d4d3))
* home balance card shows this month's income and expenses ([103c1ae](https://github.com/krevindiou/bagheera/commit/103c1ae80e2331b7991a88e74c4a07a9df50b2c2))
* let members pick how many rows a paginated list shows ([82d8cb3](https://github.com/krevindiou/bagheera/commit/82d8cb3645acddac25fd671989b794516dc43d46))
* **reports:** compute periodic, cumulative, breakdown and total results ([fa5dfce](https://github.com/krevindiou/bagheera/commit/fa5dfce8f6ebfe911ac196d1d7ba9093534fbd20))
* **reports:** recreate the report tables for the new report model ([6ef688a](https://github.com/krevindiou/bagheera/commit/6ef688a01c6361729906408b80462cfb6db26259))
* **reports:** resolve a report definition into the operations it covers ([3112f2a](https://github.com/krevindiou/bagheera/commit/3112f2aad2650dedeb506e937c7e551b7ea9ade8))
* **reports:** resolve a report's relative or custom date range ([652f9b4](https://github.com/krevindiou/bagheera/commit/652f9b407507fb1fe1bba8cfabd9227933150420))
* **reports:** serve report results, previews and their operations ([21c7602](https://github.com/krevindiou/bagheera/commit/21c7602fbe0de05b10624f6a20433057dc7da708))
* **reports:** show uncategorized operations apart from the remainder ([71cdac4](https://github.com/krevindiou/bagheera/commit/71cdac4efd94d57212c6743f2e7433c247da6115))
* **web:** account cards on the home page ([b37bce7](https://github.com/krevindiou/bagheera/commit/b37bce7ac77f1b2d94c21855feb328d2323626e9))
* **web:** account tabs and the amount to reconcile as a filter ([697fb91](https://github.com/krevindiou/bagheera/commit/697fb91f0bb27cfff7bf89983615c603f82cbc33))
* **web:** accounts page as bank cards with row menus and a closed section ([f05befc](https://github.com/krevindiou/bagheera/commit/f05befcd8cef8dce667927139ec957fcb2ad237c))
* **web:** align account cards, operation rows and the operation form on direction B ([a08cf13](https://github.com/krevindiou/bagheera/commit/a08cf1397a8f9874dee2741cb211e46ead612ed6))
* **web:** amount input takes the locale's decimal comma; segmented type switch ([a3073b5](https://github.com/krevindiou/bagheera/commit/a3073b5ab3d5139800795a40ce585b29cd64cbb6))
* **web:** an Upcoming page for every account's scheduled operations ([117fa83](https://github.com/krevindiou/bagheera/commit/117fa83cccd3bd0c2b3375a16cde67e8ec47c04b))
* **web:** AppDialog, a centred modal form ([845c8e8](https://github.com/krevindiou/bagheera/commit/845c8e87c0afd5b56b9493cfc3dba883bc3a9062))
* **web:** avatar menu with settings, language and sign-out ([b028b95](https://github.com/krevindiou/bagheera/commit/b028b9590d03f8297ef6cd2dd49cee79009d9ff7))
* **web:** balance chart with range pills and a fitted, uncluttered axis ([08018d7](https://github.com/krevindiou/bagheera/commit/08018d7eaf62f718ce89cfee097ed3f102b6cb31))
* **web:** bank and account forms in the dialog ([45d6ad5](https://github.com/krevindiou/bagheera/commit/45d6ad5e11437521a841f1096c2877655b2e9d90))
* **web:** chart colours from the design tokens ([4a7c3e2](https://github.com/krevindiou/bagheera/commit/4a7c3e2f86d21c142925864a1a66929cd1023c31))
* **web:** chart summary and data table for the balance chart ([51e987b](https://github.com/krevindiou/bagheera/commit/51e987bbfa59c8e5b63f057f08fae0c8163b54ea))
* **web:** choose a category or payment method for several import rows ([77dfe0c](https://github.com/krevindiou/bagheera/commit/77dfe0c4a4da8aa33a4f0f329dc7727110df08cb))
* **web:** create reports from a question with a live preview ([a4f844a](https://github.com/krevindiou/bagheera/commit/a4f844a82043d106c880a92fd6d35561a282a945))
* **web:** design tokens with light and dark values ([9f5e150](https://github.com/krevindiou/bagheera/commit/9f5e1503348980b56ccf140fdd5a2e6734e7fdb8))
* **web:** designed empty states on the home page ([1d7cb0d](https://github.com/krevindiou/bagheera/commit/1d7cb0d188795c01bf32d6da727944478b05570a))
* **web:** edit and unreconcile selected operations in bulk ([278ed8e](https://github.com/krevindiou/bagheera/commit/278ed8ea97bec07845194a80cfcdf8a7e2c088ea))
* **web:** fill the home balance card with last month's biggest income and expense ([6039971](https://github.com/krevindiou/bagheera/commit/6039971e7cf71489250fae044c5671e65434fbfe))
* **web:** filter a report by tags ([25edc02](https://github.com/krevindiou/bagheera/commit/25edc02fa4257233bc9fe386a4c5d1c8c5209b76))
* **web:** filter bar with removable chips on the operations page ([1c6b1dc](https://github.com/krevindiou/bagheera/commit/1c6b1dcece2825fd7d3e17791cda9a5ea6ac2bc9))
* **web:** greeting and balance hero on the home page ([8d93dca](https://github.com/krevindiou/bagheera/commit/8d93dca14a3023148b95c55a6aab188a5d8c085f))
* **web:** group the account tabs under their bank's name ([b8c8fcd](https://github.com/krevindiou/bagheera/commit/b8c8fcd08003acb280e606018705f139f86f94f1))
* **web:** import a statement from anywhere, choosing the account ([cec06e9](https://github.com/krevindiou/bagheera/commit/cec06e901e95fc44cc05c6e7bff1362364ad1999))
* **web:** import in three steps, File, Review and Confirm ([55ed6ba](https://github.com/krevindiou/bagheera/commit/55ed6ba449552baa15751abd63396506f6338f6e))
* **web:** import rows as a list ([c01e30b](https://github.com/krevindiou/bagheera/commit/c01e30bd40d80c64adf77f220a47198a9f3f2a73))
* **web:** ink-selected chips, no chart dots, triangles on the home balance, app-like signed-out preview ([7536544](https://github.com/krevindiou/bagheera/commit/7536544c5e96377bc7d3c5d619b7012c3c2eeabd))
* **web:** key figures of a report ([8f9dd4d](https://github.com/krevindiou/bagheera/commit/8f9dd4d22016251a724ef19ec6bc0b6e4c016c4d))
* **web:** navigation model for the top and tab bars ([f109c34](https://github.com/krevindiou/bagheera/commit/f109c34f862fc1f227bcdec5a53d67f60b50d50b))
* **web:** new operation from anywhere ([0849fbb](https://github.com/krevindiou/bagheera/commit/0849fbbecd032f2078c296b0e613b47d8d468b55))
* **web:** offer New operation in the operations empty state ([f88dab9](https://github.com/krevindiou/bagheera/commit/f88dab98b17c2d7ffa23fd3c623fed1958e4504b))
* **web:** operation form in a dialog, in the spec's order ([a3fb142](https://github.com/krevindiou/bagheera/commit/a3fb142b038fb27d5644880e98c33ad21d6e100c))
* **web:** Operations destination, remembering the last account ([519e3a3](https://github.com/krevindiou/bagheera/commit/519e3a301b974e330aa92b8303f4875d9f38a47c))
* **web:** operations grouped by day with badges and whole-row edit ([1d05b5e](https://github.com/krevindiou/bagheera/commit/1d05b5e196091cc5284d548dbd975586e19bdb10))
* **web:** operations header follows direction B, balances panel folded into the subtitle ([512a1d8](https://github.com/krevindiou/bagheera/commit/512a1d88349b48076967b05c134722530d4a0bdb))
* **web:** pinned reports as cards on the home page ([dc59cfb](https://github.com/krevindiou/bagheera/commit/dc59cfb96f230278135cb8b6984c06a34c148bc7))
* **web:** public pages say what Bagheera is ([8aeb13b](https://github.com/krevindiou/bagheera/commit/8aeb13b4440424fde7b61e2edc9d333c2a48f233))
* **web:** report editor in the dialog, each type by its question ([49959ee](https://github.com/krevindiou/bagheera/commit/49959ee1daa795bb0c2e3c17b547749ab1a081ad))
* **web:** report types, form schema and starting questions ([567f440](https://github.com/krevindiou/bagheera/commit/567f440a7f81adb70929bc920c871b54e96d975f))
* **web:** reports as a list and the chosen report's detail ([31647c4](https://github.com/krevindiou/bagheera/commit/31647c4266cec1f16005285c52d2b5bf0fe86374))
* **web:** review an import by four figures and status pills ([9603d59](https://github.com/krevindiou/bagheera/commit/9603d59a2cb714e61c5c73e3496e4d7ddf5398e9))
* **web:** scheduler form in the dialog ([697c471](https://github.com/krevindiou/bagheera/commit/697c4714755a0833d615651fbabd9d27a61304f3))
* **web:** settings in sections, each with its one save ([d44b75f](https://github.com/krevindiou/bagheera/commit/d44b75fdd6c92f2754650d7579cdb27ccc98457b))
* **web:** show a report's figures, chart and operations ([fa22c57](https://github.com/krevindiou/bagheera/commit/fa22c579f86cbcad7d4ec6d3b9fbb3637faccc47))
* **web:** show the empty state card on the list pages ([c46ea85](https://github.com/krevindiou/bagheera/commit/c46ea85b3632b119564fedf4426147662fcf0973))
* **web:** show the empty state card when the dashboard has no active account ([0826698](https://github.com/krevindiou/bagheera/commit/082669870fd034e3a0f39468e78a710f0535dd14))
* **web:** sign-up preselects the country of the time zone ([d64d895](https://github.com/krevindiou/bagheera/commit/d64d895cffe27e39f715cd3b6cc6dad38a3e5ba0))
* **web:** signed amounts and the main currency ([69103f0](https://github.com/krevindiou/bagheera/commit/69103f00204a3844d3d59270c1345d65ecf211c7))
* **web:** switch the UI face to Host Grotesk ([9928fbe](https://github.com/krevindiou/bagheera/commit/9928fbeac63a4c2700014a6e23ea96cde7d289e6))
* **web:** tag operations, show their tags and search by them ([0779850](https://github.com/krevindiou/bagheera/commit/07798509f7012c229381e94df7b2bae9a22a2c34))
* **web:** the account chart reuses the home chart's pills, clean line and load error ([81c5384](https://github.com/krevindiou/bagheera/commit/81c538429e108a26c0c360bb36784addae82d4c4))
* **web:** the next scheduled operations on the home page ([6b97ef5](https://github.com/krevindiou/bagheera/commit/6b97ef507f26681da28dbafedff3be14a4760f04))
* **web:** theme choice in the account menu, following the system by default ([c27f90b](https://github.com/krevindiou/bagheera/commit/c27f90bcc985b6a25f60962e59647e072e0b86c1))
* **web:** theme preference with light default ([956c08b](https://github.com/krevindiou/bagheera/commit/956c08b539f5102d64fc2bdb7d85c62bbabbda61))
* **web:** time zone as a city and its offset, by region ([c22214b](https://github.com/krevindiou/bagheera/commit/c22214b35533183fd86a7765e556e0682e9ee994))
* **web:** top bar, mobile tab bar and page widths ([9e1eee3](https://github.com/krevindiou/bagheera/commit/9e1eee391f7fccab4c17b9a3e49a9b999e76a1f3))
* **web:** upcoming schedulers across accounts ([0b1972e](https://github.com/krevindiou/bagheera/commit/0b1972e030053920d60646a9face1a5aca569aa5))


### Bug Fixes

* **api:** keep a worktree's api up whatever its demo data does ([56416e1](https://github.com/krevindiou/bagheera/commit/56416e173a91812a396135b1132346e6bd082ee9))
* **ci:** ignore the Go CVEs in caddy:2-alpine until an image carries Go 1.27.5 ([dd96080](https://github.com/krevindiou/bagheera/commit/dd960800050e7062e76bb8941d9c8b8ab4b96a31))
* claim a worktree only when the claim is certain and safe ([da27ec7](https://github.com/krevindiou/bagheera/commit/da27ec713d60dc05ce9c241701b78b70fcde81f2))
* **claude:** check commands after if, elif, while and until ([aac67ed](https://github.com/krevindiou/bagheera/commit/aac67edeeea32c909b8fa41e39cd5b435f010014))
* **claude:** check each line's push, and push only once the steps pass ([6c126d1](https://github.com/krevindiou/bagheera/commit/6c126d14848f9415ad3db07764420d77bd1fda8e))
* **claude:** deny a push to a refspec pattern, which can write main ([213e252](https://github.com/krevindiou/bagheera/commit/213e2523037c77d9b2590dd0dc954661c2ae85d4))
* **claude:** deny a push to heads/main, which git resolves to main ([a5b074e](https://github.com/krevindiou/bagheera/commit/a5b074e57f80b05b9d6e5449c8915aca625a4a41))
* **claude:** deny push option prefixes, strip &&gt; and &gt;| redirections ([5f4cb4d](https://github.com/krevindiou/bagheera/commit/5f4cb4d192954f9954f56580501282219f908124))
* **claude:** deny the matching refspec, which pushes main too ([7a6c777](https://github.com/krevindiou/bagheera/commit/7a6c777760565687687683fd619b643746846ed7))
* **claude:** expand ~ in a leading cd before reading the branch ([e9b097b](https://github.com/krevindiou/bagheera/commit/e9b097bc4caa00a011ad2820729e196fd228b1b8))
* **claude:** read braces as part of push arguments ([aebc1ee](https://github.com/krevindiou/bagheera/commit/aebc1ee32a60fa08f80c0d9c28caf41d26761c75))
* **claude:** read push arguments around redirections, deny --branches ([a26cc4f](https://github.com/krevindiou/bagheera/commit/a26cc4fd464b902f8a41160af5a6291c826656bc))
* **claude:** skip the value of every push option that takes the next word ([3338553](https://github.com/krevindiou/bagheera/commit/33385531a16835060ded250004e36e235e5f7d52))
* **dashboard:** count only operations up to today in the overview ranking ([fa6da10](https://github.com/krevindiou/bagheera/commit/fa6da10a1d56a4abe7cb8b3f0c6297502a8b7abb))
* **dashboard:** keep a long bank subtotal inside its block ([f6d0b44](https://github.com/krevindiou/bagheera/commit/f6d0b44907c6aac47a9f9b071f1773be848290a0))
* **dashboard:** leave future-dated operations out of the overview ranking ([bdf705d](https://github.com/krevindiou/bagheera/commit/bdf705d95910da92c625500ed58c4e2739bb589a))
* **deps:** update minor and patch updates ([0e769f6](https://github.com/krevindiou/bagheera/commit/0e769f6e683bdc9db430091860b9c21a059f06f1))
* **docker:** address review of the worktree cookie names ([364e55d](https://github.com/krevindiou/bagheera/commit/364e55d9bbfa2dafcd79bf344e13c14fbb812fb4))
* **docker:** build packages/* each time the dev api starts ([910ce37](https://github.com/krevindiou/bagheera/commit/910ce37dec9ea5a8000be0b1b1ce6c112f4a53c5))
* **docker:** stop a worktree's containers before removing it ([c6a77ee](https://github.com/krevindiou/bagheera/commit/c6a77ee01f64dad26bb8a6769664c8c080e5dfe9))
* emoji fallback fonts; keep empty homepage reports on Home ([ac1af54](https://github.com/krevindiou/bagheera/commit/ac1af540027251ef3eec20c8dac1b56b12258aa9))
* keep focus on the tags field after removing a tag, and accept null tags on create ([8967495](https://github.com/krevindiou/bagheera/commit/8967495bd7b2cec6faf6bd02ec2c9979bfada9ce))
* **reports:** cap a report's account selection with a FIELD_LIMITS entry ([21a71d4](https://github.com/krevindiou/bagheera/commit/21a71d4bc84b9c2db9cdf6928131b7ae8c01297f))
* **reports:** leave out opening balances and operations dated after today ([2ab2354](https://github.com/krevindiou/bagheera/commit/2ab2354f39c5913c4893b9a9b5766f9a3392b97c))
* **reports:** leave out transfers between a report's accounts and rename the remainder buckets ([59ec94c](https://github.com/krevindiou/bagheera/commit/59ec94c6e043f3bd2b6c45945c2142731bf68e6c))
* **reports:** leave periods cut by the range out of the period figures ([acd7420](https://github.com/krevindiou/bagheera/commit/acd7420b37c2d45bc47ef0b3368522e9bdb82349))
* **reports:** match nothing when a report's categories are all unknown ([b79e8b6](https://github.com/krevindiou/bagheera/commit/b79e8b6c37f3c374e3346fcf0af69d603fb81000))
* **reports:** name an unknown report category category_not_found ([7d179a1](https://github.com/krevindiou/bagheera/commit/7d179a1077df858c938632ee60620ee69e49ac15))
* **reports:** refuse an account selection that matches none of the member's accounts ([af5dcdd](https://github.com/krevindiou/bagheera/commit/af5dcdda4fc4dc3c94a42efa4f48d2a4e658f2ba))
* **web:** a pasted French amount is read once; a ruled-out transfer target is dropped ([c6344be](https://github.com/krevindiou/bagheera/commit/c6344be5d2cde2f2c41e957359dfa5715056b909))
* **web:** a row's actions menu is no longer clipped by its table card ([66d5893](https://github.com/krevindiou/bagheera/commit/66d589308bc54d96a705844e1844b02c84a49625))
* **web:** a stored time zone this browser doesn't know, pills at 13px, settings formatting ([dee6874](https://github.com/krevindiou/bagheera/commit/dee6874fb3635d905eb159410c3457b6b760fe49))
* **web:** account pills wrap instead of clipping; import account select grouped by bank ([e95aa2c](https://github.com/krevindiou/bagheera/commit/e95aa2c00c5b68d79d80ba50f8fef0e7d2dd15fd))
* **web:** cache the upcoming lists, and hold transfers to an account no longer in use ([76c13e4](https://github.com/krevindiou/bagheera/commit/76c13e49b06ddd4fcf7a4d5e1eac8d531532354f))
* **web:** centre the text of an editable tag pill ([bb0ce22](https://github.com/krevindiou/bagheera/commit/bb0ce22c6b148cd05176064af537b28f98f94130))
* **web:** closed accounts layout, scroll to top on navigation, transfer direction label, settings redirect and not-found page ([9e98493](https://github.com/krevindiou/bagheera/commit/9e984931602be9e3c64a37ebd78159a095ac975c))
* **web:** dark-theme contrast on the skip link, selects and badges; whole-number chart ticks ([3754856](https://github.com/krevindiou/bagheera/commit/375485695bf9db5676b2c44bbe1459d66dda89bb))
* **web:** draw a breakdown as rows of name, bar and amount ([73788d6](https://github.com/krevindiou/bagheera/commit/73788d618d6aca7cc287e277b5112dab8fd58e89))
* **web:** draw operation tags as the theme's pills, with an edge ([799754e](https://github.com/krevindiou/bagheera/commit/799754e1e85b8f296856c7e142f7695fea8ccd14))
* **web:** focus back after a row action, row menus as disclosures, deep link with cached banks ([9c74397](https://github.com/krevindiou/bagheera/commit/9c74397a91bf7f20c43e296df1826b441b0f6bbd))
* **web:** format report chart axes in the app locale ([dff947e](https://github.com/krevindiou/bagheera/commit/dff947eb5840acc578dfac06b96809269ef97fbe))
* **web:** give a breakdown report's homepage card its mini chart ([e4e5525](https://github.com/krevindiou/bagheera/commit/e4e5525da96768e2bc8e5d2fecd681f5cd2ec118))
* **web:** give the balance card a fixed width and a bolder total ([6a9bf9b](https://github.com/krevindiou/bagheera/commit/6a9bf9b06fc5e1d77efd8d3b12fec2aa849bb7ef))
* **web:** give the breakdown chart a value axis and show its amounts on hover ([6e8def3](https://github.com/krevindiou/bagheera/commit/6e8def35e3d53fc0a2bedef1be69ccf1276b29b4))
* **web:** home page change reads the range on screen, and counts from zero since the start ([5277ebc](https://github.com/krevindiou/bagheera/commit/5277ebc48fc217f587afe6de93e85fae70cd545e))
* **web:** keep an unticked remembered tag in the search panel ([81558d8](https://github.com/krevindiou/bagheera/commit/81558d86a7ffc9a1b72b13f7abacec2696ccdf10))
* **web:** keep quick filters on their own account and the latest search ([c7fd938](https://github.com/krevindiou/bagheera/commit/c7fd938a7683620b95dd0e2c1267e57d0c02c8c8))
* **web:** keep the account chart and its pills up while another range loads ([dc37253](https://github.com/krevindiou/bagheera/commit/dc372533557e68e44be926d4ab5c8c213c02e18b))
* **web:** keep the import selection to the rows on screen ([e4d2f10](https://github.com/krevindiou/bagheera/commit/e4d2f103d2ff5876e8a8a236b4f26142bcff2907))
* **web:** keep the page size's own type on sent searches ([8dae038](https://github.com/krevindiou/bagheera/commit/8dae038b54f349770f791966dfb9fb6903f248bb))
* **web:** let a long tag pill wrap instead of overflowing ([c059c36](https://github.com/krevindiou/bagheera/commit/c059c3676a4e3986ab7e094b9f3a5be673f6420e))
* **web:** let sign-out and the question picker past the unsaved-edits guard ([6ef8d28](https://github.com/krevindiou/bagheera/commit/6ef8d285d801881706d735bb63cab6498330b2b0))
* **web:** list a tag once in the tag filters whatever its case ([af4e1a5](https://github.com/krevindiou/bagheera/commit/af4e1a5b686ee86ca552b120deca07b6aa8d1723))
* **web:** make a full tags field read-only, not disabled, so it keeps focus ([de8dc35](https://github.com/krevindiou/bagheera/commit/de8dc35eefdb3ff5dc7f51d1ac7ed98516439df3))
* **web:** menu choices as toggle buttons; batch edit opens with focus inside ([5be7ab2](https://github.com/krevindiou/bagheera/commit/5be7ab28e4f1b58fe2e4db7f1a399351326f6c85))
* **web:** mount the root package.json in the dev container ([c6413b5](https://github.com/krevindiou/bagheera/commit/c6413b5a728d8b9922b37a21e91907796ac31dfe))
* **web:** name the brand link on phones and keep focus clear of the bars ([8832581](https://github.com/krevindiou/bagheera/commit/883258178ca4fecfff805f03f0a72d06f7dc24c1))
* **web:** name the report form's tags field apart from its tags prop ([1e174a1](https://github.com/krevindiou/bagheera/commit/1e174a1b9ee458612ac3dabfaaeddb14b5ff6824))
* **web:** New operation defaults to the account last looked at ([7d7c4d9](https://github.com/krevindiou/bagheera/commit/7d7c4d90fa120b5963b9027c80a9244a6542e50f))
* **web:** no chart read for a deleted report, no wrong report while the new one loads, no zero average ([143b769](https://github.com/krevindiou/bagheera/commit/143b769b1e70182494c114a4b1b260f5906223fe))
* **web:** nothing under 13px in the account menu and tab bar; danger and half-checked boxes on tokens ([251aa47](https://github.com/krevindiou/bagheera/commit/251aa47a30298d2a5fd3b7a0a2e0c9c414d400f7))
* **web:** one name per concept across the UI ([d34d54a](https://github.com/krevindiou/bagheera/commit/d34d54a5b05ce4c90f7f1401a9865513d3fedfd2))
* **web:** open a new report at once and guard unsaved report edits ([6cc93db](https://github.com/krevindiou/bagheera/commit/6cc93dbb60679384e8023910cae7f5086473e23d))
* **web:** operations list and upcoming rows read alike ([902fb89](https://github.com/krevindiou/bagheera/commit/902fb89730e355e9b20cd4db975100e9c93944af))
* **web:** pin this month's income and expenses to the bottom of the balance card ([ea16cb5](https://github.com/krevindiou/bagheera/commit/ea16cb546025359473cf302a2f09ea719532b35f))
* **web:** red negative balance on Home cards, quieter charts, signed report totals ([30fab48](https://github.com/krevindiou/bagheera/commit/30fab48b14bc961bf4177bd383b16e10dd404c64))
* **web:** rename the search panel's selected tags apart from its tags prop ([0b68905](https://github.com/krevindiou/bagheera/commit/0b689057d7f7f9f6345b2f4617f017b792b48e26))
* **web:** review fixes for the UI audit changes ([705506c](https://github.com/krevindiou/bagheera/commit/705506cf220a52f73b0dd90dbfe96ca6f340bca1))
* **web:** reword the French report date order message ([048b9e4](https://github.com/krevindiou/bagheera/commit/048b9e40e8925818bdec6d297389b2adc0171b15))
* **web:** row menu opens above its button near the viewport bottom ([ba714e5](https://github.com/krevindiou/bagheera/commit/ba714e5f6c19741f3cff1d10cff73a14ab7387e7))
* **web:** set the category path apart from the payment method in operation rows ([c228ce7](https://github.com/krevindiou/bagheera/commit/c228ce7a834ea040d506bf91aeff6e3257fa905d))
* **web:** settings pages use the full page width ([24aee8a](https://github.com/krevindiou/bagheera/commit/24aee8ac1ddb048fcd7e87e87205350b43857e73))
* **web:** settings, dialogs, account menu and form details ([522c96a](https://github.com/krevindiou/bagheera/commit/522c96a417e866e92963b00e2242464b01bdccd0))
* **web:** show one add button on an empty accounts or schedulers page ([510b04f](https://github.com/krevindiou/bagheera/commit/510b04fa7592ceab30ab07ce3c4f4f50eeebedfa))
* **web:** show the axes of the homepage's report charts ([1e2c0d9](https://github.com/krevindiou/bagheera/commit/1e2c0d94f1243c497e376536cb45ba4b4425fe2d))
* **web:** show the report operations' filter chip ([bd2c29f](https://github.com/krevindiou/bagheera/commit/bd2c29fbafe6c591d31429755cf5c0b321bb9ab5))
* **web:** show the schedulers' category path with the same chevron as the operation rows ([4b908c0](https://github.com/krevindiou/bagheera/commit/4b908c00192224304f60bc8c0753ed31586a4919))
* **web:** sign report tooltips and show each display's main figure on its card ([0bb7c6d](https://github.com/krevindiou/bagheera/commit/0bb7c6d91e2599b0368f57fa462f6db62b9217f2))
* **web:** sign-up sends the locale shown at submit; no nested main when signed in ([6e9b398](https://github.com/krevindiou/bagheera/commit/6e9b3989319b34df2d86fece99900fb7031b0fea))
* **web:** span a multi-currency homepage report across the row ([cb5e9ec](https://github.com/krevindiou/bagheera/commit/cb5e9ec3a94486972b4077149f562cf8b63bf7ba))
* **web:** start the import over on another account, apply batch choices by a button ([64d2895](https://github.com/krevindiou/bagheera/commit/64d2895d8db7dcd9f4534f10a6fa207f6dd669f7))
* **web:** state the tags limit in the tags field's hint ([073e84f](https://github.com/krevindiou/bagheera/commit/073e84fbdc60cd783c90c07d2d48b8f2af5c286a))
* **web:** type the starting questions and translate report form errors ([457115a](https://github.com/krevindiou/bagheera/commit/457115ac4d50f3c6b4d43d15224052901cb7d758))
* **web:** use a kitchen renovation as the tags hint's example ([87a61e3](https://github.com/krevindiou/bagheera/commit/87a61e3598d237a779b7921ef0f404f1b11b6f85))
* **web:** wrap a skipped import row's choices instead of overlapping the date ([abbd6f2](https://github.com/krevindiou/bagheera/commit/abbd6f28aaaec4dbb758d09849156c1e1e6f4208))

## [3.1.0](https://github.com/krevindiou/bagheera/compare/v3.0.0...v3.1.0) (2026-12-12)


### Features

* **api:** name a new passkey after its authenticator ([6189281](https://github.com/krevindiou/bagheera/commit/618928174275339d019282e335a7ec7cd2c7793e))
* **api:** name the Sentry release after the app version ([c7c530f](https://github.com/krevindiou/bagheera/commit/c7c530f138995c5287aad34ff5092044ff81daf3))
* name a passkey at sign-up and rename it afterwards ([2672a38](https://github.com/krevindiou/bagheera/commit/2672a38764a6ba7d0951fd0bb2e80eaefa3e412f))
* **web:** add the clock icon to the scheduled operations button ([e36a113](https://github.com/krevindiou/bagheera/commit/e36a113059531206cb0b105cd8ddc39a3930d1e8))
* **web:** clean pasted amounts in amount fields ([eb657d6](https://github.com/krevindiou/bagheera/commit/eb657d630b4691b93e0434443c0cfae58b4c6acc))
* **web:** give the scheduled operations page the wide layout ([0f3e1fe](https://github.com/krevindiou/bagheera/commit/0f3e1fee9bc499a8c3f0aa47130a82de1d5bc554))
* **web:** group report creation under a single button ([d66b8e8](https://github.com/krevindiou/bagheera/commit/d66b8e8f7ee0d45c98d314152e4b2922cfd3a4c9))
* **web:** put the app version in the page source and Sentry reports ([c00aeed](https://github.com/krevindiou/bagheera/commit/c00aeed01d8cedaa2393d3d4c0db3a658bb8639a))
* **web:** suggest known third parties in the import label editor and the search panel ([27d6bf5](https://github.com/krevindiou/bagheera/commit/27d6bf5086fc10f91ff0f7827ec120a406b7d71c))
* **web:** suggest known third parties in the report filter ([08eade4](https://github.com/krevindiou/bagheera/commit/08eade47bfa560027cfbfadafd12331fb7aae02b))


### Bug Fixes

* **api:** count quota on the create's transaction, not the pool ([02091ac](https://github.com/krevindiou/bagheera/commit/02091ac5f68fad3e36636a84481c9248a6d31ae8))
* **api:** expose the currency enum on account response DTOs ([46bad42](https://github.com/krevindiou/bagheera/commit/46bad4220b4b017077cff3920e0e06bc575829cf))
* **api:** ignore internal transfers in the biggest income and expense ([91a78e4](https://github.com/krevindiou/bagheera/commit/91a78e498eaf00aeac059b0a3da31c1bfab1382a))
* **api:** preload Sentry's init with node --import in production ([6ff0275](https://github.com/krevindiou/bagheera/commit/6ff02755eae928b141b7dd206edac80a29530afb))
* **api:** prune security events even when the sweep's catch-ups fail ([c50c07c](https://github.com/krevindiou/bagheera/commit/c50c07cfbe99bdce7fb4346c2835f7cc522bfd5b))
* **api:** prune security events older than a year ([ab49bf8](https://github.com/krevindiou/bagheera/commit/ab49bf85c9f61ce4e032207db088f828bf885158))
* **ci:** key the apk upgrade rebuild on the run attempt ([9881af6](https://github.com/krevindiou/bagheera/commit/9881af6b4fc1bfcb1ff1dbaf34d4732fe06e36ee))
* **deps:** clear OSV findings on minimatch and vue-i18n ([9f90648](https://github.com/krevindiou/bagheera/commit/9f90648e5627fc7055a1aa395e404bcd3da5bf65))
* **deps:** update cross-spawn and glob for security advisories ([4c97f23](https://github.com/krevindiou/bagheera/commit/4c97f23672fbbb1157969cab7794a32447550f28))
* **deps:** update minor and patch updates ([172678c](https://github.com/krevindiou/bagheera/commit/172678cdde8f61a1ddbecb79cec52fa3bf32d607))
* **docker:** rebuild the apk upgrade layer on every CI image build ([dbbbd97](https://github.com/krevindiou/bagheera/commit/dbbbd9770d9ceafd38bf86611ad6e8523f32bd62))
* handle review findings on passkey rename and naming ([2fd07ac](https://github.com/krevindiou/bagheera/commit/2fd07acdc85f0a8f2780e1e913547a9e8ebfc49b))
* **money:** keep toMajorUnits exact at the scale's own decimals ([79316e6](https://github.com/krevindiou/bagheera/commit/79316e60190718274925e5688a69b9bfff0b2d3b))
* open the name editor on the id the API returns for a new passkey ([f0c2ba6](https://github.com/krevindiou/bagheera/commit/f0c2ba69284745b2a4e495618194da0e38122404))
* **reports:** build the distribution sides by name ([dad8ec7](https://github.com/krevindiou/bagheera/commit/dad8ec7df1ec99f293fbf5afd8f806a67a8e97dd))
* type the WebAuthn endpoints in the generated API client ([d8e7fec](https://github.com/krevindiou/bagheera/commit/d8e7fecfdbb526293e0a442d12c001e48c4b3b7c))
* **web:** cap the report third-party filter at its column width ([7478786](https://github.com/krevindiou/bagheera/commit/7478786dd68c92ca5217aa6beea454fabda7a084))
* **web:** close popover menus when attention moves elsewhere ([bf4a311](https://github.com/krevindiou/bagheera/commit/bf4a3110bf0d499976848a04a956b6d7d8c05f03))
* **web:** draw charts in the accent until the accounts load ([5285c50](https://github.com/krevindiou/bagheera/commit/5285c500f5b6cd2bd0e9bd7eefc77bfada1312c5))
* **web:** drop the no-op type from the new third-party suggestions ([57af68c](https://github.com/krevindiou/bagheera/commit/57af68c68315b0651da220fb17229b8324b82293))
* **web:** fall back to the palette when the accounts fail to load ([9ef6750](https://github.com/krevindiou/bagheera/commit/9ef675043d72d5f24ea8be7a80a9cd23c35cbf65))
* **web:** group report form accounts by bank ([99a3f30](https://github.com/krevindiou/bagheera/commit/99a3f307e5a30671d37af8f550a00d34306291de))
* **web:** group transfer account choices by bank ([c67787a](https://github.com/krevindiou/bagheera/commit/c67787abf0fed10434846466aff9c913b00e9371))
* **web:** harden pasted amount cleaning ([8302dfa](https://github.com/krevindiou/bagheera/commit/8302dfa847eae7205abe8d4a9cb12dc9a4f2e5a6))
* **web:** harden the passkey name inputs after review ([14b78d4](https://github.com/krevindiou/bagheera/commit/14b78d49407928c1c16e7d21b026a58983d6b7a9))
* **web:** hide chart point markers on long histories ([d0d18b7](https://github.com/krevindiou/bagheera/commit/d0d18b7b318a0e29afce841f042a0725838ca9b9))
* **web:** key account option groups by position, list the outside transfer first ([4e5a6d3](https://github.com/krevindiou/bagheera/commit/4e5a6d30f6792d0be3b3d71d51d5cc8af64d8693))
* **web:** take the import's touched accounts before confirming ([01b5980](https://github.com/krevindiou/bagheera/commit/01b5980cc4ad767ddcbbf0fe6f1ef7fcb0a70e95))


### Performance Improvements

* **api:** generate a scheduler's occurrences in one batch ([2fe0738](https://github.com/krevindiou/bagheera/commit/2fe07386b367b5c102b7b03576ec8530035fb85c))

## [3.0.0](https://github.com/krevindiou/bagheera/compare/v2.1.0...v3.0.0) (2026-11-28)


### ⚠ BREAKING CHANGES

* production runs the new bagheera-postgres image, whose package must be made public before the first deploy. Rolling back after the upgrade starts the data as it was on upgrade day.

### Features

* **import:** hold a statement for an hour after its latest preview ([e42925c](https://github.com/krevindiou/bagheera/commit/e42925c8424463c2e54860bd18a6b38cc62d03fd))
* **postgres:** add an image that upgrades the previous major on start ([69d628f](https://github.com/krevindiou/bagheera/commit/69d628f8958bb7471988c4b204fc245a4f81be59))
* **postgres:** refuse unsafe states and keep the old cluster on failure ([7639c17](https://github.com/krevindiou/bagheera/commit/7639c17e97f5e14f87bad5caec8bf29fd310b71e))
* run Postgres from an image that upgrades 18 to 19 on start ([1f4fba5](https://github.com/krevindiou/bagheera/commit/1f4fba5bdcbea4da3cacca8c8c4e0c230f695601))


### Bug Fixes

* **import:** evict and refresh held statements atomically ([5dbbd7c](https://github.com/krevindiou/bagheera/commit/5dbbd7c733636982229455f6cf1ca74155e69a55))
* **postgres:** drop the base gosu binary from the image scan ([6f5170a](https://github.com/krevindiou/bagheera/commit/6f5170a30a893f991b260fc479d9e142f2e456fd))
* **postgres:** lock the volume and close gaps found in review ([847719f](https://github.com/krevindiou/bagheera/commit/847719fd4eafb2704d8145c54273a5724c24f22f))
* **postgres:** never start beside a running server, and stop cleanly ([572b70f](https://github.com/krevindiou/bagheera/commit/572b70f53763e7965b20bc3f078a418c295b27f8))

## [2.1.0](https://github.com/krevindiou/bagheera/compare/v2.0.0...v2.1.0) (2026-11-27)


### Features

* **web:** collapse closed banks on the accounts page ([3e4a805](https://github.com/krevindiou/bagheera/commit/3e4a8051fef16c04c79fa8acae144e68ce141c7a))


### Bug Fixes

* **web:** wait for accounts and reword the close-bank confirmation ([800e256](https://github.com/krevindiou/bagheera/commit/800e2565f1400f8e22a5f32c48c84ca91ef07432))

## [2.0.0](https://github.com/krevindiou/bagheera/compare/v1.0.4...v2.0.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* **backup:** backups no longer run from GitHub Actions. The new backup service needs at least one destination configured in docker/prod.env (BACKUP_* variables) or BACKUP_DISABLED=true, otherwise make deploy fails at the backup-validate pre-deploy step. The secrets BACKUP_SSH_PRIVATE_KEY, DEPLOY_HOST and DEPLOY_HOST_KNOWN_HOSTS and the host-side backup user are no longer used. The bagheera-backup GHCR package must be made public after its first publish.

### Features

* **backup:** add backup image, test harness and config validation ([c9a643a](https://github.com/krevindiou/bagheera/commit/c9a643a6e9c1ebb5bf3a6e25bf9a808501865826))
* **backup:** add backup-run with the restic destination ([c46acc4](https://github.com/krevindiou/bagheera/commit/c46acc4e5d8d53759f319b6f364d75e53f221801))
* **backup:** add entrypoint, scheduler, SFTP material and healthcheck ([43bd8b4](https://github.com/krevindiou/bagheera/commit/43bd8b43022a1feedaa5709ec7493a29b687fe07))
* **backup:** add failure alerts, success report and weekly restic check ([2bcc5e1](https://github.com/krevindiou/bagheera/commit/2bcc5e1c3594b5b842097fe99fff6c9fa41c5ced))
* **backup:** add the age-encrypted email destination ([462f522](https://github.com/krevindiou/bagheera/commit/462f522a26b176b435e97625d0a4cdc77983efb9))
* **backup:** replace the GitHub-triggered backup with the backup container ([d5c0a9d](https://github.com/krevindiou/bagheera/commit/d5c0a9d11e9c3a0a95f0c6970bb941c80276d35d))
* **backup:** wire the backup service into the stack, CI and image pipeline ([04b3f81](https://github.com/krevindiou/bagheera/commit/04b3f81eb2ee9cb900a74a6adbfd1efeb68250d6))


### Bug Fixes

* **backup:** fix review findings ([be46d4b](https://github.com/krevindiou/bagheera/commit/be46d4bb375d4502eaf6fba988476104755ebb2e))
* **backup:** harden after the final review ([7b14880](https://github.com/krevindiou/bagheera/commit/7b1488085b993b5ef333d1459417d8e173a3d3f8))

## [1.0.4](https://github.com/krevindiou/bagheera/compare/v1.0.3...v1.0.4) (2026-11-19)


### Miscellaneous Chores

* release 1.0.4 ([706234b](https://github.com/krevindiou/bagheera/commit/706234b151587348df262fec2eb0d3c7bf8a3502))

## [1.0.3](https://github.com/krevindiou/bagheera/compare/v1.0.2...v1.0.3) (2026-11-19)


### Bug Fixes

* **ci:** let the e2e containers write to the runner checkout ([e9cd497](https://github.com/krevindiou/bagheera/commit/e9cd4970cec506912d66f7ed2b0b0b71f53cce38))

## [1.0.2](https://github.com/krevindiou/bagheera/compare/v1.0.1...v1.0.2) (2026-11-19)


### Bug Fixes

* **e2e:** build workspace packages and bound the api health wait ([84704b0](https://github.com/krevindiou/bagheera/commit/84704b0b5576b25635f1f289c07ae3856bca9270))

## [1.0.1](https://github.com/krevindiou/bagheera/compare/v1.0.0...v1.0.1) (2026-11-19)


### Features

* **reference-data:** add bakery, bars, butcher, markets and wine food categories ([2e31938](https://github.com/krevindiou/bagheera/commit/2e31938fcc4c9f6e0e7c2d819ecd2a6339829b19))
* **web:** show the account balances after an import in its preview ([2a309a6](https://github.com/krevindiou/bagheera/commit/2a309a684ff44d6e60bb6fd9e306113c70705e41))


### Bug Fixes

* **api:** keep a report narrowed when its only accounts were deleted ([1280265](https://github.com/krevindiou/bagheera/commit/12802654ffd086746a913c3d36adea6504cda566))
* **ci:** prefix the pinned Snyk CLI version with v ([71d9e27](https://github.com/krevindiou/bagheera/commit/71d9e278c30c7f75922437486ad9a6f641725a24))
* **deps:** dedupe unplugin ([cadff45](https://github.com/krevindiou/bagheera/commit/cadff45d77b8c834107333ae69cb49cbb51f3ddd))
* **deps:** force esbuild &gt;=0.28.1 and minimatch &gt;=11.0.1 ([7c1228a](https://github.com/krevindiou/bagheera/commit/7c1228a701e21672e2a37007d4a72096182cb598))
* **deps:** update minor and patch updates ([8391a7a](https://github.com/krevindiou/bagheera/commit/8391a7a81b72a96b8f77f6a276881d4ca1d755c1))
* **deps:** upgrade nodemailer to 10.5.0 and force qs &gt;=6.16.2 ([ddef129](https://github.com/krevindiou/bagheera/commit/ddef129c2e04048ad2a01eed4c808337ff547b33))
* **web:** keep each tab's operation search paging on its own criteria ([a6ae382](https://github.com/krevindiou/bagheera/commit/a6ae382077e42925169615301409b1b1cded41b8))
* **web:** keep the dashboard on screen when a chart range change fails ([433e2f4](https://github.com/krevindiou/bagheera/commit/433e2f4df0100b53f85f8925b65c60604aaeb899))
* **web:** reload an open report chart when its report is saved ([d26a6d3](https://github.com/krevindiou/bagheera/commit/d26a6d3f6d8fe872022e3bfe6914e678fa12ba93))
* **web:** step back to the last page when a schedulers page comes back empty ([38e2a0f](https://github.com/krevindiou/bagheera/commit/38e2a0f20fe80629411958916f739ca0043cae98))
* **web:** step back to the last page when an operations page comes back empty ([0542408](https://github.com/krevindiou/bagheera/commit/0542408f06666121638ca1f82645587c7df1c196))
* **web:** store the time zone that was sent, not one picked while saving ([1374285](https://github.com/krevindiou/bagheera/commit/1374285d8b6370333bf91133430b83c03b3196f8))


### Performance Improvements

* **api:** index the operation payee for contains searches ([717e100](https://github.com/krevindiou/bagheera/commit/717e1009a39bde19d21d6f53b246ca6003f55682))


### Miscellaneous Chores

* release 1.0.1 ([9ab96f8](https://github.com/krevindiou/bagheera/commit/9ab96f8de4d2afe21ea8b67b67b61eb73a6ec461))


### Continuous Integration

* publish images on release-please releases instead of every push ([c1a4220](https://github.com/krevindiou/bagheera/commit/c1a4220a5925b3d4b96809c3ee6ee7494f95f82b))

## 1.0.0 (2026-11-18)


### Features

* **reference-data:** add bakery, bars, butcher, markets and wine food categories ([2e31938](https://github.com/krevindiou/bagheera/commit/2e31938fcc4c9f6e0e7c2d819ecd2a6339829b19))
* **web:** show the account balances after an import in its preview ([2a309a6](https://github.com/krevindiou/bagheera/commit/2a309a684ff44d6e60bb6fd9e306113c70705e41))


### Bug Fixes

* **api:** keep a report narrowed when its only accounts were deleted ([1280265](https://github.com/krevindiou/bagheera/commit/12802654ffd086746a913c3d36adea6504cda566))
* **ci:** prefix the pinned Snyk CLI version with v ([71d9e27](https://github.com/krevindiou/bagheera/commit/71d9e278c30c7f75922437486ad9a6f641725a24))
* **deps:** dedupe unplugin ([cadff45](https://github.com/krevindiou/bagheera/commit/cadff45d77b8c834107333ae69cb49cbb51f3ddd))
* **deps:** force esbuild &gt;=0.28.1 and minimatch &gt;=11.0.1 ([7c1228a](https://github.com/krevindiou/bagheera/commit/7c1228a701e21672e2a37007d4a72096182cb598))
* **deps:** update minor and patch updates ([8391a7a](https://github.com/krevindiou/bagheera/commit/8391a7a81b72a96b8f77f6a276881d4ca1d755c1))
* **deps:** upgrade nodemailer to 10.5.0 and force qs &gt;=6.16.2 ([ddef129](https://github.com/krevindiou/bagheera/commit/ddef129c2e04048ad2a01eed4c808337ff547b33))
* **web:** keep each tab's operation search paging on its own criteria ([a6ae382](https://github.com/krevindiou/bagheera/commit/a6ae382077e42925169615301409b1b1cded41b8))
* **web:** keep the dashboard on screen when a chart range change fails ([433e2f4](https://github.com/krevindiou/bagheera/commit/433e2f4df0100b53f85f8925b65c60604aaeb899))
* **web:** reload an open report chart when its report is saved ([d26a6d3](https://github.com/krevindiou/bagheera/commit/d26a6d3f6d8fe872022e3bfe6914e678fa12ba93))
* **web:** step back to the last page when a schedulers page comes back empty ([38e2a0f](https://github.com/krevindiou/bagheera/commit/38e2a0f20fe80629411958916f739ca0043cae98))
* **web:** step back to the last page when an operations page comes back empty ([0542408](https://github.com/krevindiou/bagheera/commit/0542408f06666121638ca1f82645587c7df1c196))
* **web:** store the time zone that was sent, not one picked while saving ([1374285](https://github.com/krevindiou/bagheera/commit/1374285d8b6370333bf91133430b83c03b3196f8))


### Performance Improvements

* **api:** index the operation payee for contains searches ([717e100](https://github.com/krevindiou/bagheera/commit/717e1009a39bde19d21d6f53b246ca6003f55682))


### Continuous Integration

* publish images on release-please releases instead of every push ([c1a4220](https://github.com/krevindiou/bagheera/commit/c1a4220a5925b3d4b96809c3ee6ee7494f95f82b))
