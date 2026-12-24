import { Context } from "grammy";
import { db } from "#/prisma/db";
import logger from "#/config/logger";
import { syncUserProfilePhoto } from "#/services/profilePhotoService";

export const startCommand = async (ctx: Context) => {
  const telegramId = ctx.from?.id;
  const firstName = ctx.from?.first_name || "friend";
  const lastName = ctx.from?.last_name || null;
  const username = ctx.from?.username || null;

  const existingUser = await db.orm.public.User.where({ telegramId: BigInt(telegramId!) }).first();

  if (existingUser) {
    return ctx.reply("You are already registered!");
  }

  const user = await db.orm.public.User.create({
    telegramId: BigInt(telegramId!),
    username,
    firstName,
    lastName,
  });

  await ctx.reply(`Welcome, ${firstName}! You have been registered successfully.`);

  // Upload profile photo to R2 (never store Telegram file URLs, they embed the bot token)
  try {
    await syncUserProfilePhoto(ctx.api, user);
  } catch (error) {
    logger.error({ error, telegramId }, "Failed to sync profile photo during registration");
  }
};

export default startCommand;
