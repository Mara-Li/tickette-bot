# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [2.0.0](https://github.com/Mara-Li/tickette-bot/compare/v1.3.0...v2.0.0) (2026-12-24)

### ⚠ BREAKING CHANGES

* /embed is removed. Use "Edit ticket" on the public message to edit it, or on the template to send it again.
* /fields, /role, /rename, /ping and the options of /new are removed, use the wizard instead.
* create and manage tickets from a wizard

### Features

* clearer buttons for the fields of a ticket ([8e7c4fe](https://github.com/Mara-Li/tickette-bot/commit/8e7c4feb8d34e906ab411fcabf79e9f8b1293957))
* close button, options, new fields and several types per message ([403b764](https://github.com/Mara-Li/tickette-bot/commit/403b764b8ea870fee3310985f2e805efba2ad14d))
* color picker and size of the thumbnail ([56ce935](https://github.com/Mara-Li/tickette-bot/commit/56ce9352f9348ed906ba6fcaeaed1e1b90edcb58))
* create and edit ticket types from a wizard ([80409b6](https://github.com/Mara-Li/tickette-bot/commit/80409b66d1558d80411394d852b59b367c37d09a))
* create and manage tickets from a wizard ([47bf680](https://github.com/Mara-Li/tickette-bot/commit/47bf680e4d9ead30aae6b3dcc264d45af726466e))
* edit the public message with a right click and components v2 ([b17ef84](https://github.com/Mara-Li/tickette-bot/commit/b17ef840739669afcce8d88b4601398a57b7e338))
* **new:** choose the channel where the template is saved ([65f9681](https://github.com/Mara-Li/tickette-bot/commit/65f9681d1aaa42b5acfe4d7429c6957ab146641d))
* questions to unfold on the public message ([dd296f2](https://github.com/Mara-Li/tickette-bot/commit/dd296f2e34132616f0f0140c535189e3225f514c))
* remove a type of ticket with a trash button ([42018b1](https://github.com/Mara-Li/tickette-bot/commit/42018b112ecb34b058f7455fed309d01d135559a))
* remove the color and the images with trash buttons ([9122cbb](https://github.com/Mara-Li/tickette-bot/commit/9122cbb9dc1ab8c714f58b1ad8cde0df13613bd6))
* **wizard:** choose what to edit on the public message from a menu ([1ab0b92](https://github.com/Mara-Li/tickette-bot/commit/1ab0b921b57ddc8246116ec605b7b6456e58b121))
* **wizard:** clearer panel to edit the public message ([133746c](https://github.com/Mara-Li/tickette-bot/commit/133746c06ec9f796beb0edc306096b15c5095c94))
* **wizard:** clearer panel to edit the public message ([4cec488](https://github.com/Mara-Li/tickette-bot/commit/4cec48850674d73664affd9dbecab3077362e6ce))
* **wizard:** remove the color and the images from an overflow menu ([7e2c1d8](https://github.com/Mara-Li/tickette-bot/commit/7e2c1d8233031419a919205bd006a1d88a4f1d27))
* **wizard:** same layout for the types and the questions of a message ([1023ecb](https://github.com/Mara-Li/tickette-bot/commit/1023ecb13c8d91dea5cc4a02dce1af9541f08a92))

### Bug Fixes

* close a ticket even if its thread is not in the cache ([0a2d98c](https://github.com/Mara-Li/tickette-bot/commit/0a2d98ce20768a97280722581c236866a74978ea))
* **embed:** parse every color format and really move the embed ([8308c77](https://github.com/Mara-Li/tickette-bot/commit/8308c774fd816e9a7e9870a049291fde1c78afe4))
* handle the failures found in review ([9f68c4e](https://github.com/Mara-Li/tickette-bot/commit/9f68c4e9277093b3a105edd9f3c8b90b7e8facfd))
* **i18n:** enable typed translation keys and add the missing ones ([4e710b1](https://github.com/Mara-Li/tickette-bot/commit/4e710b1b8767693331d629b761171c254370f076))
* report errors to the user and fix private_thread ([05224b0](https://github.com/Mara-Li/tickette-bot/commit/05224b04231c56bd17ffdb2366fd75bb1efced96))
* **tickets:** respect discord limits when opening a ticket ([d41b784](https://github.com/Mara-Li/tickette-bot/commit/d41b784d5d91ee2abf8c4212493a121ea338941c))
* **wizard:** don't list the templates of the channels hidden from the member ([f35dd99](https://github.com/Mara-Li/tickette-bot/commit/f35dd99c5f53156e3d87b5eb76de06d6b3d253e6))

## [1.3.0](https://github.com/Lisandra-dev/ticket-thread/compare/v1.2.0...v1.3.0) (2025-10-10)


### Features

* add private thread creation command with modal for role selection ([3773418](https://github.com/Lisandra-dev/ticket-thread/commit/37734189816900febe54c87a76eba6ed418d08b1))


### Bug Fixes

* add ticket creation button text in modals and improve type handling in interactions ([5e985e9](https://github.com/Lisandra-dev/ticket-thread/commit/5e985e981dc18f01acf8e4887f85c68c6f547a71))
* improve modal field type descriptions and enhance user/role/channel selection handling ([f71e242](https://github.com/Lisandra-dev/ticket-thread/commit/f71e2428d1c3cc2f30fe99b604bfb5fae259f893))
* update command interaction types and improve embed field handling ([4bf601e](https://github.com/Lisandra-dev/ticket-thread/commit/4bf601ed25f3f200a54a4a4eec75b4243eedc708))
* update field type handling to use TemplateType for better type safety ([aaa040d](https://github.com/Lisandra-dev/ticket-thread/commit/aaa040d77e8774ff243312130496942e448d2d48))

## 1.2.0 (2025-02-11)


### Features

* add more default VALUE and refactor ([39ec705](https://github.com/Lisandra-dev/ticket-thread/commit/39ec7054d840946ecba2d831a48c9fb0957426cc))
* add ping role functionality and update localization ([ac6313e](https://github.com/Lisandra-dev/ticket-thread/commit/ac6313e473be1b04ad916a54cdadc10bf57f1202))
* alllow to edit embed ([a02bdbf](https://github.com/Lisandra-dev/ticket-thread/commit/a02bdbf97658d4b1fe0c99a7f55373fbe7809ad6))
* allow to recreate embeds ([a20d432](https://github.com/Lisandra-dev/ticket-thread/commit/a20d4321dcfbce3c770785bcb1dffd71e8be5734))
* allow to recreate the embed from the template ([b684648](https://github.com/Lisandra-dev/ticket-thread/commit/b684648169dda45603a7bd0430de53690ccf29f5))
* allow to use message link to edit ([e3651dd](https://github.com/Lisandra-dev/ticket-thread/commit/e3651dd052d232dbf11604b3650a1b3721857cc1))
* reorder boolean option for ping command and update localizations ([235d775](https://github.com/Lisandra-dev/ticket-thread/commit/235d77524e6da71e705b07e007a627c1e78f14a3))
* use the guild lang for the message embed ([c8bcb64](https://github.com/Lisandra-dev/ticket-thread/commit/c8bcb64cf0e78a2c389a673eaca8e73c711177d6))


### Bug Fixes

* add validation in discord for field id ([236ed73](https://github.com/Lisandra-dev/ticket-thread/commit/236ed735291e42b07b334096739eb1c31e3cf69b))
* crash when color is not edited ([7fd06b6](https://github.com/Lisandra-dev/ticket-thread/commit/7fd06b6fcbd00cc66680e38fc51ca53c10cb4ba2))
* crash with max lenght ([62c4771](https://github.com/Lisandra-dev/ticket-thread/commit/62c4771877f9255a905576897cf6e021f679ac62))
* disallow invitable for created thread ([00a89ef](https://github.com/Lisandra-dev/ticket-thread/commit/00a89eff8605590ecf3bbb4027cdca33e16681b0))
* escape translation value ([1aadcad](https://github.com/Lisandra-dev/ticket-thread/commit/1aadcadddd6fff067ac0f192886aef0af18f76db))
* field not found ([84798cf](https://github.com/Lisandra-dev/ticket-thread/commit/84798cfa9a7abe633a82536e53554266744aa457))
* force fetching ([0f362dc](https://github.com/Lisandra-dev/ticket-thread/commit/0f362dc94678b023c9af07c7ac44c6f8da5dde38))
* forgot to clone the template before deleting value ([2b49601](https://github.com/Lisandra-dev/ticket-thread/commit/2b49601ee30f35af0247fe1ecdd684b4ff37e789))
* path ([0483274](https://github.com/Lisandra-dev/ticket-thread/commit/0483274f83848500facd4b2674e7c3a0967b98a4))
* remove useless intents ([63ad8f8](https://github.com/Lisandra-dev/ticket-thread/commit/63ad8f8bcfa906671dce21d0e79a19dc8d9d6bd3))
* remove useless template variable ([70c0bf4](https://github.com/Lisandra-dev/ticket-thread/commit/70c0bf40da5893ea95feb2170b8ba3ff9ab9e4c1))
* slice paragraph to 11 characters ([326d5e5](https://github.com/Lisandra-dev/ticket-thread/commit/326d5e5741a3beeae7ecfc985ed34413f97a061f))
* useless delete last message as ephemeral is used ([963bd7c](https://github.com/Lisandra-dev/ticket-thread/commit/963bd7c661889cef170cee713763e70d7522604c))

## 1.1.0 (2025-02-11)


### Features

* add more default VALUE and refactor ([39ec705](https://github.com/Lisandra-dev/ticket-thread/commit/39ec7054d840946ecba2d831a48c9fb0957426cc))
* add ping role functionality and update localization ([ac6313e](https://github.com/Lisandra-dev/ticket-thread/commit/ac6313e473be1b04ad916a54cdadc10bf57f1202))
* alllow to edit embed ([a02bdbf](https://github.com/Lisandra-dev/ticket-thread/commit/a02bdbf97658d4b1fe0c99a7f55373fbe7809ad6))
* allow to recreate embeds ([a20d432](https://github.com/Lisandra-dev/ticket-thread/commit/a20d4321dcfbce3c770785bcb1dffd71e8be5734))
* allow to recreate the embed from the template ([b684648](https://github.com/Lisandra-dev/ticket-thread/commit/b684648169dda45603a7bd0430de53690ccf29f5))
* allow to use message link to edit ([e3651dd](https://github.com/Lisandra-dev/ticket-thread/commit/e3651dd052d232dbf11604b3650a1b3721857cc1))
* implement i18next for localization and update command descriptions ([ea3bb78](https://github.com/Lisandra-dev/ticket-thread/commit/ea3bb78d7c1761fc00885ad7185cb336d8791aa7))
* reorder boolean option for ping command and update localizations ([235d775](https://github.com/Lisandra-dev/ticket-thread/commit/235d77524e6da71e705b07e007a627c1e78f14a3))
* use the guild lang for the message embed ([c8bcb64](https://github.com/Lisandra-dev/ticket-thread/commit/c8bcb64cf0e78a2c389a673eaca8e73c711177d6))


### Bug Fixes

* crash when color is not edited ([7fd06b6](https://github.com/Lisandra-dev/ticket-thread/commit/7fd06b6fcbd00cc66680e38fc51ca53c10cb4ba2))
* crash with max lenght ([62c4771](https://github.com/Lisandra-dev/ticket-thread/commit/62c4771877f9255a905576897cf6e021f679ac62))
* disallow invitable for created thread ([00a89ef](https://github.com/Lisandra-dev/ticket-thread/commit/00a89eff8605590ecf3bbb4027cdca33e16681b0))
* field not found ([84798cf](https://github.com/Lisandra-dev/ticket-thread/commit/84798cfa9a7abe633a82536e53554266744aa457))
* force fetching ([0f362dc](https://github.com/Lisandra-dev/ticket-thread/commit/0f362dc94678b023c9af07c7ac44c6f8da5dde38))
* forgot to clone the template before deleting value ([2b49601](https://github.com/Lisandra-dev/ticket-thread/commit/2b49601ee30f35af0247fe1ecdd684b4ff37e789))
* path ([0483274](https://github.com/Lisandra-dev/ticket-thread/commit/0483274f83848500facd4b2674e7c3a0967b98a4))
* remove useless intents ([63ad8f8](https://github.com/Lisandra-dev/ticket-thread/commit/63ad8f8bcfa906671dce21d0e79a19dc8d9d6bd3))
* remove useless template variable ([70c0bf4](https://github.com/Lisandra-dev/ticket-thread/commit/70c0bf40da5893ea95feb2170b8ba3ff9ab9e4c1))
* slice paragraph to 11 characters ([326d5e5](https://github.com/Lisandra-dev/ticket-thread/commit/326d5e5741a3beeae7ecfc985ed34413f97a061f))
* useless delete last message as ephemeral is used ([963bd7c](https://github.com/Lisandra-dev/ticket-thread/commit/963bd7c661889cef170cee713763e70d7522604c))
