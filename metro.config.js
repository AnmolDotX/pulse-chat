const { getDefaultConfig } = require("expo/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Keep repository documentation and agent skills strictly out of Metro / APK bundles
const nonAppBlockList = [/[/\\]docs[/\\].*/, /[/\\]\.agents[/\\].*/];
const existingBlockList = config.resolver.blockList;

config.resolver.blockList = Array.isArray(existingBlockList)
  ? [...existingBlockList, ...nonAppBlockList]
  : existingBlockList
    ? [existingBlockList, ...nonAppBlockList]
    : nonAppBlockList;

module.exports = config;
