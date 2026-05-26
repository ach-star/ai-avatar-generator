'use strict'
const utils = require('../../../utils/globals');
const service = require('../services/character');
const logger = require('../../../config/logger');
const serviceChat = require('../services/chat.js');
const modelsLabFuncs = require('../../../lib/modelslab')
const { getLanguage, createSummaryForChat, generateCharacterBio } = require('../utils/userUtils');
const moment = require('moment')
const { setChatPrompt, setPromptData, setChatPromptCopy, setSafeChatPrompt, headShotPrompt, setImagePrompt, animeImagePrompt, animeImagePromptV1, setImagePromptV1, setMaleImagePromptV1, animeRequestImage, realisticRequestImage, headShotPromptMale, setImagePromptFantasy, fantasyRequestImage } = require('../../../utils/prompts');
const { animeImagePromptV2 } = require('../../../utils/prompts_experimental');
const { animeCharacter,fantasyCharacter, realisticCharacter, animeImage, realisticImage, videoGeneration, fantasyImage } = require('../../../queues/queues');
const appearanceTypes = [
  'Personality', 'Hobby', 'ClothingStyle', 'BodyType', 'Breast', 'Butt', 'BodyType', 'EyeColor', 'HairStyle', 'HairColor', 'HairTexture', 'FaceShape', 'SkinTone', 'Tattoos'
];
const mongoose = require('mongoose');


exports.appearances = async (req, res) => {
  try {
    const data = req.body;
    let language = await getLanguage(req);

    const langCode = language.code || 'en';
    const category = data.category;

    if (!['Romantic', 'Friendship'].includes(category)) {
      return utils.sendErrorResponse({ message: __("INVALID_TYPE_SELECTED"), status_code: 400 }, res);
    }

    const baseSearch = {
      "titles.language": langCode,
      category,
      $or: [
        { gender: data.gender },
        { gender: { $exists: false } },
        { gender: null }
      ],
      styleType: data.styleType,
    };
    console.log("baseSearch=====>", baseSearch)
    //  personalities: await getAppearance({ ...baseSearch }, 'Personality', langCode),
    const appearances = {
      personalities: await getAppearance({
        "titles.language": langCode,
        category, styleType: data.styleType, gender: "all"
      }, 'Personality', langCode),
      breast: await getAppearance({ ...baseSearch }, 'Breast', langCode),
      butt: await getAppearance({ ...baseSearch }, 'Butt', langCode),
      bodyType: await getAppearance({ ...baseSearch }, 'BodyType', langCode),
      eyeColor: await getAppearance({ ...baseSearch }, 'EyeColor', langCode),
      hairStyle: await getAppearance({ ...baseSearch }, 'HairStyle', langCode),
      hairLength: await getAppearance({ ...baseSearch }, 'HairLength', langCode),
      hairColor: await getAppearance({ ...baseSearch }, 'HairColor', langCode),
      clothingStyle: await getAppearance({ ...baseSearch }, 'ClothingStyle', langCode),
      tattoos: await getAppearance({ ...baseSearch }, 'Tattoos', langCode),
      faceShape: await getAppearance({ ...baseSearch }, 'FaceShape', langCode),
      hobby: await getAppearance({ ...baseSearch }, 'Hobby', langCode),
      age: await getAppearance({ ...baseSearch }, 'Age', langCode),
      roleplayBackstory: await getAppearance({
        "titles.language": langCode,
        category, styleType: data.styleType, gender: "all"
      }, 'RoleplayBackstory', langCode),
      fantasyBackstory: await getAppearance({
        "titles.language": langCode,
        category, styleType: data.styleType, gender: "all"
      }, 'FantasyBackstory', langCode),
      roleplayStyle: await getAppearance({
        "titles.language": langCode,
        category, styleType: data.styleType, gender: "all"
      }, 'RoleplayStyle', langCode),
      fantasyStyle: await getAppearance({
        "titles.language": langCode,
        category, styleType: data.styleType, gender: "all"
      }, 'FantasyStyle', langCode),
      ethnicity: await getAppearance({
        "titles.language": langCode,
        category, styleType: data.styleType, gender: data.gender
      }, 'Ethnicity', langCode),
    };
    console.log(appearances.ethnicity, 'appearances.fantasy');

    if (data.category === "Romantic") {
      appearances.fantasy = await getAppearance({ ...baseSearch }, 'Fantasy', langCode);
    }

    if (data.gender === 'male') {

      appearances.penis = await getAppearance({ ...baseSearch }, 'Penis', langCode);
      appearances.beardType = await getAppearance({ ...baseSearch }, 'BeardType', langCode);
      appearances.bodyHair = await getAppearance({ ...baseSearch }, 'BodyHair', langCode);
    }

    appearances.questions = await getQuestionsByCategory(category, data.styleType, langCode);

    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: appearances }, res);
  } catch (error) {
    logger.error(req.logAction, "Character Appearances error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
};


exports.add = async (req, res) => {
  try {
    const data = req.body
    const user = req.user
    data.user = user

    console.log("user=======>", user)
    if (data.name === "" || !("name" in data)) {
      // generate random name
      data.name = await utils.generateRandomName(data.gender)
    }
    if (data.age) {
      data.age = data.age == "18" ? data.age : utils.randomAge(data.age);
      data.dob = moment().subtract(data.age, 'years').format('DD MMM YYYY') || "";
    }
    const promptData = await setPromptData(data, user)
    data.promptData = promptData
    data.chatPrompt = data.category === "Friendship" ? await setSafeChatPrompt(promptData) : await setChatPromptCopy(promptData, promptData.gender)
    console.log("chatPrompt=======>", data.chatPrompt)
    data.seed = parseInt(`${Math.floor(Date.now() / 1000)}${Math.floor(1000 + Math.random() * 90000)}`).toString();
    console.log("promptData=======>", promptData)
    data.imagePrompt = data.style == "Anime" ? await animeImagePrompt(promptData, data?.gender) : await setImagePrompt(promptData, data?.gender, data);
    console.log(" data.imagePrompt ", data.imagePrompt)
    data.profilePrompt = await headShotPrompt(promptData);
    data.status = "pending";
    console.log("data.profilePrompt ", data.profilePrompt)

    const character = await service.createCharacter(data);

    //Request to public charater
    if (data.isRequestedPublic === 'public') {
      const newRequestedPublicCharacterData = {
        userId: user._id,
        characterId: character._id,
      }
      const newRequestedPublicCharacter = await service.createRequestedPublicCharacter(newRequestedPublicCharacterData);
      character.requestedPublicCharacter = newRequestedPublicCharacter._id;
      await character.save();
    }

    data.nsfw = false;
    data._id = character?._id;
    /////queue work start
    if (data.style == "Anime") {
      await animeCharacter.add(data);
    } else {
      await realisticCharacter.add(data);
    }
    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: character }, res);

  } catch (error) {
    console.log("error====>", error)
    logger.error(req.logAction, "Character Add error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
}

exports.addV1 = async (req, res) => {
  try {
    const data = req.body
    const user = req.user
    data.user = user

    if (typeof data.gender === 'string') {
      const g = data.gender.trim().toLowerCase();
      data.gender = g === 'male' ? 'male' : 'female';
    } else {
      data.gender = 'female';
    }

    if (typeof data.clothingStyle === 'string') {
      const raw = data.clothingStyle.trim();
      data.clothingStyle = raw
        .split(' ')
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
    }

    // Default safe fallbacks for hair attributes
    data.hairStyle = (data.hairStyle || 'wavy').toString();
    data.hairLength = (data.hairLength && data.hairLength.toString().trim() !== '' ? data.hairLength : 'short').toString();
    data.hairColor = (data.hairColor || 'brown').toString();

    if (data.name === "" || !("name" in data)) {
      // generate random name
      data.name = await utils.generateRandomName(data.gender)
    }
    if (data.age) {
      data.age = data.age == "18" ? data.age : utils.randomAge(data.age);
      data.dob = moment().subtract(data.age, 'years').format('DD MMM YYYY') || "";
    }
    const promptData = await setPromptData(data, user)
    data.promptData = promptData
    data.bio = generateCharacterBio(data);
    try {
      const aiBio = await modelsLabFuncs.enhanceIntroduction(data.bio);
      console.log(aiBio, 'data.bio1');
    } catch (error) {
      console.log("error====>", error)
    }
    console.log(data.bio, 'data.bio');
    data.chatPrompt = data.category === "Friendship" ? await setSafeChatPrompt(promptData) : await setChatPromptCopy(promptData, promptData.gender)
    data.seed = parseInt(`${Math.floor(Date.now() / 1000)}${Math.floor(1000 + Math.random() * 90000)}`).toString();

    // Route prompt generation: anime → animeImagePromptV2, others → setImagePromptV1
    const isAnimeStyle = data.style == "Anime" || (data.style && data.style.toLowerCase().includes('anime'));
    const isFantasy = data.style == "Fantasy";

    if (isAnimeStyle) {
      data.imagePrompt = await animeImagePromptV2(promptData, data.gender)
    } else if (isFantasy) {
      console.log('isFantasy=>', isFantasy);
      data.imagePrompt = await setImagePromptFantasy(promptData, data?.gender, data);
      // data.imagePrompt = 'smooth marble-like skin texture, blood-drained complexion, subtle blue undertones, soft matte finish'
    } else if (data.gender === "male") {
      data.imagePrompt = await setMaleImagePromptV1(promptData, data?.gender, data);
    } else {
      data.imagePrompt = await setImagePromptV1(promptData, data?.gender, data);
    }

    // Extract and log final prompt and negative prompt only
    const parts = data.imagePrompt?.split('Negative prompt:');
    const positivePrompt = parts[0].trim();
    const negativePrompt = parts[1]?.trim() || '';
    console.log(positivePrompt, 112, negativePrompt, 232);
    logger.info(`[ADD CHARACTER V1] Final Prompt - Positive: ${positivePrompt.substring(0, 100)}...`);
    logger.info(`[ADD CHARACTER V1] Final Prompt - Negative: ${negativePrompt}`);

    if (data.gender === 'male') {
      data.profilePrompt = await headShotPromptMale(promptData);
    } else {
      data.profilePrompt = await headShotPrompt(promptData);
    }
    data.status = "pending";

    const character = await service.createCharacter(data);
    //Request to public charater
    if (data.isRequestedPublic === 'public') {
      const newRequestedPublicCharacterData = {
        userId: user._id,
        characterId: character._id,
      }
      const newRequestedPublicCharacter = await service.createRequestedPublicCharacter(newRequestedPublicCharacterData);
      character.requestedPublicCharacter = newRequestedPublicCharacter._id;
      await character.save();
    }

    data.nsfw = false;
    data._id = character?._id;
    /////queue work start
    if (data.style == "Anime") {
      await animeCharacter.add(data);
    }else if (isFantasy) {
      await fantasyCharacter.add(data);
    } else {
      await realisticCharacter.add(data);
    }
    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: character }, res);

  } catch (error) {
    console.log("error====>", error)
    logger.error(req.logAction, "Character Add error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
}
exports.addV2 = async (req, res) => {
  try {
    const data = req.body
    const user = req.user
    data.user = user

    // Normalize and harden incoming payload to prevent prompt mismatches
    // Normalize gender to 'male' | 'female'
    if (typeof data.gender === 'string') {
      const g = data.gender.trim().toLowerCase();
      data.gender = g === 'male' ? 'male' : 'female';
    } else {
      data.gender = 'female';
    }

    // Normalize clothingStyle to Title Case per word (e.g., 'elegant' -> 'Elegant')
    if (data?.clothingStyle && typeof data?.clothingStyle === 'string') {
      const raw = data.clothingStyle.trim();
      data.clothingStyle = raw
        .split(' ')
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
    }

    // Default safe fallbacks for hair attributes
    data.hairStyle = (data.hairStyle || 'wavy').toString();
    data.hairLength = (data.hairLength && data.hairLength.toString().trim() !== '' ? data.hairLength : 'short').toString();
    data.hairColor = (data.hairColor || 'brown').toString();

    if (data.name === "" || !("name" in data)) {
      // generate random name
      data.name = await utils.generateRandomName(data.gender)
    }
    if (data.age) {
      data.age = data.age == "18" ? data.age : utils.randomAge(data.age);
      data.dob = moment().subtract(data.age, 'years').format('DD MMM YYYY') || "";
    }
    const promptData = await setPromptData(data, user)
    data.promptData = promptData
    data.bio = generateCharacterBio(data);
    console.log(data.bio, 'data.bio');

    data.chatPrompt = data.category === "Friendship" ? await setSafeChatPrompt(promptData) : await setChatPromptCopy(promptData, promptData.gender)
    data.seed = parseInt(`${Math.floor(Date.now() / 1000)}${Math.floor(1000 + Math.random() * 90000)}`).toString();

    const isAnimeStyle = data.style == "Anime" || (data.style && data.style.toLowerCase().includes('anime'));
    const isFantasy = data.style == "Fantasy";

    if (isAnimeStyle) {
      data.imagePrompt = await animeImagePromptV2(promptData, data.gender)
    } else if (isFantasy) {
      data.imagePrompt = await setImagePromptFantasy(promptData, data?.gender, data);
    } else if (data.gender === "male") {
      data.imagePrompt = await setMaleImagePromptV1(promptData, data?.gender, data);
    } else {
      data.imagePrompt = await setImagePromptV1(promptData, data?.gender, data);
    }

    // Extract and log final prompt and negative prompt only
    const parts = data.imagePrompt?.split('Negative prompt:');
    const positivePrompt = parts[0].trim();
    const negativePrompt = parts[1]?.trim() || '';
    logger.info(`[ADD CHARACTER V1] Final Prompt - Positive: ${positivePrompt.substring(0, 100)}...`);
    logger.info(`[ADD CHARACTER V1] Final Prompt - Negative: ${negativePrompt}`);

    if (data.gender === 'male') {
      data.profilePrompt = await headShotPromptMale(promptData);
    } else {
      data.profilePrompt = await headShotPrompt(promptData);
    }
    data.status = "pending";

    const character = await service.createCharacter(data);
    //Request to public charater
    if (data.isRequestedPublic === 'public') {
      const newRequestedPublicCharacterData = {
        userId: user._id,
        characterId: character._id,
      }
      const newRequestedPublicCharacter = await service.createRequestedPublicCharacter(newRequestedPublicCharacterData);
      character.requestedPublicCharacter = newRequestedPublicCharacter._id;
      await character.save();
    }

    data.nsfw = false;
    data._id = character?._id;
    /////queue work start
    if (data.style == "Anime") {
      await animeCharacter.add(data);
    } else {
      await realisticCharacter.add(data);
    }
    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: character }, res);

  } catch (error) {
    console.log("error====>", error)
    logger.error(req.logAction, "Character Add error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
}

exports.view = async (req, res) => {
  try {
    const data = req.params;
    const user = req.user;
    console.log("data===>", data)
    let character = await service.findCharacter({ _id: data._id });

    if (!character) {
      return utils.sendErrorResponse({ message: __("NOT_FOUND"), status_code: 404, data: {} }, res);
    }

    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: character }, res);
  } catch (error) {
    logger.error(req.logAction, "Character View error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
};

exports.list = async (req, res) => {
  try {
    const data = req.body;
    let pageNo = parseInt(data.pageNo) || global.env.DEFAULT_SKIP;
    let pageSize = parseInt(data.limit) || global.env.MAX_LIMIT;
    let searchData = {};

    searchData['user'] = { $eq: req.user._id };
    searchData['status'] = { $nin: ['deleted', 'failed', 'pending', "inactive"] };
    if (data.isAnime === true) {
      searchData.style = "Anime";
    } else if (data.isFantasy === true) {
      searchData.style = "Fantasy";
    } else {
      searchData.style = "Realistic";
    }
    if (data.filter) {
      searchData.gender = data.filter;
    } else {
      searchData.gender = "male";
    }
    console.log('characters=>', searchData, pageSize, pageNo, req.user._id);

    const characters = await service.characterList(searchData, pageSize, pageNo, req.user._id);
    const count = await service.characterCount(searchData);

    if (!characters.length) {
      return utils.sendSuccessResponse({ message: __("NOT_FOUND"), status_code: 200, data: [] }, res);
    }

    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: characters, count: count }, res);
  }
  catch (error) {
    logger.error(req.logAction, "Character List error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
}

exports.exploreList = async (req, res) => {
  try {
    const data = req.body;
    const user = req.user;
    let pageNo = parseInt(data.pageNo) || global.env.DEFAULT_SKIP;
    let pageSize = parseInt(data.limit) || global.env.MAX_LIMIT;
    let searchData = {};

    searchData['type'] = data.type || 'public';
    searchData['status'] = { $nin: ['deleted', 'failed', 'pending', 'inactive'] };
    if (data.style) {
      searchData["style"] = { $eq: data.style };
    }
    if (typeof data.belovedRealistic === "boolean") {
      if (data.belovedRealistic === true) {
        searchData["belovedRealistic"] = true;
      } else {
        // include false or missing field
        searchData["$or"] = [
          { belovedRealistic: false },
          { belovedRealistic: { $exists: false } }
        ];
      }
    }
 
    if (data.isAnime === true) {
      searchData.style = "Anime";
    } else if (data.style == "Fantasy") {
      searchData.style = "Fantasy";
    } else {
      searchData.style = "Realistic";
    }
    if (data.filter) {
      searchData.gender = data.filter;
    } else {
      searchData.gender = "male";
    }
    console.log(searchData, 'searchData');

    const characters = await service.characterList(searchData, pageSize, pageNo, req.user._id);
    const count = await service.characterCount(searchData);

    if (!characters.length) {
      return utils.sendSuccessResponse({ message: __("NOT_FOUND"), status_code: 200, data: [] }, res);
    }

    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: characters, count: count }, res);
  } catch (error) {
    logger.error(req.logAction, "Character Explore List error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
}


const getAppearance = async (search, type, langCode) => {
  search['type'] = type;
  console.log("search======>", JSON.stringify(search, null, 2))
  let data = await service.characterAppearance(search, langCode);
  if (!data.length) {
    const fallback = { ...search, 'titles.language': 'en' };
    data = await service.characterAppearance(fallback, 'en');
  }
  return data;
};


const getQuestionsByCategory = async (category, styleType, langCode) => {
  const search = {
    category,
    styleType,
    type: {
      $nin: ["Personality", "Breast", "Butt", "BodyType", "EyeColor", "HairStyle", "HairLength", "HairColor", "HairTexture", "ClothingStyle", "SkinTone", "Tattoos", "FaceShape", "Penis", "Hobby", "Age", "BeardType", "BodyHair", "Fantasy", "RoleplayBackstory", "FantasyBackstory", "RoleplayStyle", "FantasyStyle", 'Ethnicity']
    },
    "titles.language": langCode
  };
  console.log("search=========>", search)

  let data = await service.characterAppearance(search, langCode);
  if (!data.length) {
    const fallback = { ...search, "titles.language": "en" };
    data = await service.characterAppearance(fallback, "en");
  }

  return data;
};

// controllers/character.controller.js

exports.updateCharacterCategory = async (req, res) => {
  try {
    const { characterId, category } = req.body;
    const user = req.user;

    const character = service.findCharacter({
      _id: characterId
    });

    if (!character) {
      return utils.sendErrorResponse({ message: __("INVALID_CHARACTER_ID"), data: {} }, res);
    }

    const chatCatData = {
      "flirtStyle": "Subtle and poetic",
      "romanticEnergy": "Slow, emotionally intimate",
      "rolePreference": "A caring romantic partner",
      "emotionalAvailability": "Fully devoted and emotionally deep",
    }
    if (character.category == "Romantic") {
      chatCatData["flirtStyle"] = character.promptData["flirtStyle"] || chatCatData["flirtStyle"];
      chatCatData["romanticEnergy"] = character.promptData["romanticEnergy"] || chatCatData["romanticEnergy"];
      chatCatData["rolePreference"] = character.promptData["rolePreference"] || chatCatData["rolePreference"];
      chatCatData["emotionalAvailability"] = character.promptData["emotionalAvailability"] || chatCatData["emotionalAvailability"];
    }

    // Find the active chat for that character
    let chat = await serviceChat.findChat({
      user: user._id,
      character: characterId,
    });

    if (chat) {

      chat = await serviceChat.updateChat(
        { _id: chat._id },
        { $set: { categoryData: chatCatData, characterCategory: category } }
      );
    } else {
      chat = await serviceChat.createChat({
        user: user._id,
        character: characterId,
        categoryData: chatCatData,
        characterCategory: category
      });
    }

    return utils.sendSuccessResponse({ message: __("CHARACTER_CATEGORY_UPDATED_SUCCESSFULLY"), data: chat }, res);
  } catch (error) {
    logger.error(req.logAction, "Character Category Update Error", "ERROR: " + error.message, "STACK: " + error.stack);
    error.error_description = "Character Controller - updateCharacterCategory";
    return utils.sendErrorResponse(error, res);
  }
};


exports.genrateImage = async (req, res) => {
  try {
    const data = req.body;
    const user = req.user;
    let character = await service.findCharacter({ _id: req.params._id });
    if (!character) {
      return utils.sendErrorResponse({ message: __("NOT_FOUND"), status_code: 404, data: {} }, res);
    }

    const isAnime = character?.get('style') == "Anime";
    const isFantasy = character?.get('style') == "Fantasy";
    const nsfw = data?.imageFor ? true : false;
    let tokenUsage = { user: user?._id, character: character?._id, status: "success", type: "image", usageFrom: "tokens", usedTokens: character?.imageTokenRate };

    character.promptData.set('prompt', data.prompt)

    let reqImgPrompt = isAnime ? await animeRequestImage(character?.promptData, "", data.imageFor) : isFantasy ? await fantasyRequestImage(character?.promptData, character, data.prompt, 'image-char') : await realisticRequestImage(character?.promptData, character?.age, "", data.imageFor);
    const jobData = { userId: user?._id, nsfw: nsfw, imagePrompt: reqImgPrompt, character: character, tokenUsage: tokenUsage };
    if (isAnime) {
      await animeImage.add(jobData);
    }else if(isFantasy){
      await fantasyImage.add(jobData);
    } else {
      await realisticImage.add(jobData);
    }

    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: {} }, res);
  }
  catch (error) {
    logger.error(req.logAction, "Character generate image error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
}

exports.galleryData = async (req, res) => {
  try {
    const user = req.user
    // const characterId = req.body.characterId
    let pageNo = parseInt(req.body.pageNo) || global.env.DEFAULT_SKIP;
    let pageSize = parseInt(req.body.limit) || global.env.MAX_LIMIT;
    const sortBy = req.body.sortBy
    let searchData = {
      user: new mongoose.Types.ObjectId(user._id),
    }
    if (req.body.type) {
      searchData.imageFrom = req.body.type
    }
    if (req.body.isAnime === true) {
      searchData.style = "Anime";
    } else {
      searchData.style = "Realistic";
    }
    if (req.body.gender) {
      searchData.gender = req.body.gender;
    } else {
      searchData.gender = "male";
    }
    searchData.mediaType = req.body.mediaType || 'all';
    console.log(searchData, 'searchData1233');

    const galleryData = await service.findGalleryCharacter(searchData, pageNo, pageSize, searchData.mediaType, sortBy)
    const count = await service.countGalleryCharacters(searchData)

    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: galleryData, count }, res);

  } catch (error) {
    logger.error(req.logAction, "Character gallery error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    return utils.sendErrorResponse(error, res);
  }
}

exports.imageData = async (req, res) => {
  try {
    const user = req.user
    const characterId = req.body.characterId
    let pageNo = parseInt(req.body.pageNo) || 1;
    let pageSize = parseInt(req.body.limit) || global.env.MAX_LIMIT;
    let character = await service.findCharacter({ _id: characterId });
    const mediaType = (req.body.mediaType || "all").toLowerCase();
    const sortBy = (req.body.sortBy || "latest").toLowerCase();

    if (!character) {
      return utils.sendErrorResponse({ message: __("NOT_FOUND"), status_code: 404, data: {} }, res);
    }
    const searchData = {
      user: new mongoose.Types.ObjectId(user._id),
      character: new mongoose.Types.ObjectId(characterId),
    }
    if (req.body.type) {
      searchData.imageFrom = req.body.type
      searchData.videoFrom = req.body.type
    }
    console.log(searchData, 'searchData1233');

    const galleryData = await service.findGallery(searchData, pageNo, pageSize, mediaType, sortBy)
    let imageCount = 0;
    let videoCount = 0;

    if (mediaType === 'image') {
      imageCount = await service.galleryImagesCount(searchData);
    }
    else if (mediaType === 'video') {
      videoCount = await service.galleryVideosCount(searchData);
    }
    else { // all
      imageCount = await service.galleryImagesCount(searchData);
      videoCount = await service.galleryVideosCount(searchData);
    }
    const totalCount = imageCount + videoCount;
    return utils.sendSuccessResponse({ message: __("SUCCESS"), data: galleryData, imageCount, videoCount, count: totalCount }, res);
  } catch (error) {
    console.log("error====>", error)
    logger.error(req.logAction, "Character gallery Image error", "ERROR" + ":" + error.message, "STACK" + ":" + error.stack);
    error.error_description = "Character controller";
    return utils.sendErrorResponse(error, res);
  }
}

exports.regenerateCharacterImage = async (req, res) => {
  req.logAction = {
    uuid: req.uuid,
    apiModule: "Character",
    apiHandler: "RegenerateCharacterImage"
  };
  try {
    const data = req.body;
    const user = req.user;
    const { _id } = data;

    const character = await service.findCharacter({ _id });

    if (!character) {
      return utils.sendErrorResponse({ message: __("NOT_FOUND"), status_code: 404, data: {} }, res);
    }
    console.log(character.user.toString(), user._id.toString(), 'character.user.toString() !== user._id.toString()');

    if (character.user.toString() !== user._id.toString()) {
      return utils.sendErrorResponse({ message: __("UNAUTHORIZED"), status_code: 403, data: {} }, res);
    }

    if (character.isRegenerated === true) {
      return utils.sendErrorResponse({ message: __("CHARACTER_ALREADY_REGENERATED"), status_code: 400, data: {} }, res);
    }

    let promptData = character.promptData;
    promptData = utils.normalizePromptInput(promptData);
    const gender = character.gender || 'female';
    const style = character.style;
    const isFantasy = style == "Fantasy";

    let imagePrompt = "";
    const isAnimeStyle = style == "Anime" || (style && style.toLowerCase().includes('anime'));

    if (isAnimeStyle) {
      imagePrompt = await animeImagePromptV2(promptData, gender);
    } else if (isFantasy) {
      data.imagePrompt = await setImagePromptFantasy(promptData, data?.gender, data);
    } else if (gender === "male") {
      imagePrompt = await setMaleImagePromptV1(promptData, gender, character);
    } else {
      imagePrompt = await setImagePromptV1(promptData, gender, character);
    }

    let profilePrompt = "";
    if (gender === 'male') {
      profilePrompt = await headShotPromptMale(promptData);
    } else {
      profilePrompt = await headShotPrompt(promptData);
    }

    // Construct job data
    const jobData = {
      _id: character._id,
      user: user,
      promptData: promptData,
      imagePrompt: imagePrompt,
      profilePrompt: profilePrompt,
      gender: gender,
      style: style,
      nsfw: false,
      name: character.name,
      role: "user",
      isRegenerated: true
    };


    // Add to queue
    if (isAnimeStyle) {
      await animeCharacter.add(jobData);
    } else {
      await realisticCharacter.add(jobData);
    }

    logger.info(req.logAction, "Character image regeneration initiated", { _id });

    return utils.sendSuccessResponse({
      message: __("SUCCESS"),
      data: { status: 'processing', character }
    }, res);
  } catch (error) {
    logger.error(req.logAction, "Character Regenerate Image error", "ERROR:" + error.message, "STACK:" + error.stack);
    error.error_description = "Character controller";
    utils.sendErrorResponse(error, res);
  }
};
