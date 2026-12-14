"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { brl, fmtDateBr, type Sale } from "../lib/stats";
import AnimatedNumber from "./ui/AnimatedNumber";

/**
 * Frases originais da AURORA para celebrar cada venda registrada.
 * A ideia é motivar sem prometer resultado: liberdade, constância,
 * ambição e o brilho da aurora guiando o próximo passo.
 */
export const SALE_PHRASES = [
  "Pix caiu, mãe! Eu venci! 😭💰",
  "Hoje o miojo virou rodízio 🍜➡️🍣",
  "O cliente disse sim e eu fingi costume 😎",
  "A conta fez plim e eu sorri igual bobo ✨",
  "Vendi, logo existo no faturamento 📈",
  "Mais uma venda pra conta do Dubai 🏙️",
  "Quem riu ontem vai pedir link hoje 👀",
  "Venda feita, cara de quem sempre soube 😌",
  "Hoje não tem choro, tem Pix 😭💸",
  "Subiu o faturamento, desceu a humildade 😂",
  "Cliente novo desbloqueado 🎮💰",
  "É venda atrás de venda, tipo combo 🍔💸",
  "O celular vibrou e era dinheiro 📱💰",
  "Dubai tá logo ali, só falta o resto 😂✈️",
  "Hoje eu não peço Pix, eu recebo Pix 😎",
  "Vendi tanto que o gráfico pediu calma 📈😂",
  "Pix na conta, print no story 📸",
  "Se continuar assim, o banco vira fã 💳😂",
  "Venda registrada: modo lenda ativado 🏆",
  "O Pix caiu tão bonito que deu vontade de chorar 😭💰",
  "Os guri quer ir pra Dubai! 💸💸💸",
  "Os guri vai morar em Dubai! 🔥",
  "Os guri tá mirando Dubai! 🏆",
  "Os guri já escolheu o hotel em Dubai! 🤑",
  "Os guri quer jantar em Dubai! ✈️💸",
  "Os guri vai tirar foto em Dubai! 😭💰",
  "Os guri quer andar de Lambo! 😂💸",
  "Os guri vai comprar um jatinho! 😭💰",
  "Os guri quer morar numa mansão! 💸💸💸",
  "Os guri vai virar milionário! ✅💰",
  "Os guri tá faturando igual louco! ✈️💸",
  "Os guri fez o Pix cantar! 😂💸",
  "Os guri deu green de novo! 😎💸",
  "Os guri vendeu sem fazer força! ✈️💸",
  "Os guri fechou mais uma! 😭💰",
  "Os guri tá impossível hoje! 🏆",
  "Os guri ativou o modo lenda! 🏆",
  "Os guri zerou o game das vendas! 😭💰",
  "Os guri fez o cliente dizer sim! 😎💸",
  "Os guri transformou conversa em Pix! 😭💰",
  "O guri quer ir pra Dubai! 😂💸",
  "O guri vai morar em Dubai! 🏆",
  "O guri tá mirando Dubai! ✈️💸",
  "O guri já escolheu o hotel em Dubai! ✅💰",
  "O guri quer jantar em Dubai! 😭💰",
  "O guri vai tirar foto em Dubai! 😎💸",
  "O guri quer andar de Lambo! 🤑",
  "O guri vai comprar um jatinho! 🤑",
  "O guri quer morar numa mansão! ✅💰",
  "O guri vai virar milionário! ✈️💸",
  "O guri tá faturando igual louco! ✅💰",
  "O guri fez o Pix cantar! ✅💰",
  "O guri deu green de novo! 🏆",
  "O guri vendeu sem fazer força! ✈️💸",
  "O guri fechou mais uma! 😎💸",
  "O guri tá impossível hoje! ✈️💸",
  "O guri ativou o modo lenda! 😂💸",
  "O guri zerou o game das vendas! 🔥",
  "O guri fez o cliente dizer sim! 🚀",
  "O guri transformou conversa em Pix! 🏆",
  "A tropa quer ir pra Dubai! 🔥",
  "A tropa vai morar em Dubai! 😂💸",
  "A tropa tá mirando Dubai! 😭💰",
  "A tropa já escolheu o hotel em Dubai! ✅💰",
  "A tropa quer jantar em Dubai! 🚀",
  "A tropa vai tirar foto em Dubai! 😂💸",
  "A tropa quer andar de Lambo! 🤑",
  "A tropa vai comprar um jatinho! 🔥",
  "A tropa quer morar numa mansão! 😭💰",
  "A tropa vai virar milionário! ✅💰",
  "A tropa tá faturando igual louco! ✅💰",
  "A tropa fez o Pix cantar! 🤑",
  "A tropa deu green de novo! 😎💸",
  "A tropa vendeu sem fazer força! 💸💸💸",
  "A tropa fechou mais uma! 😭💰",
  "A tropa tá impossível hoje! 😂💸",
  "A tropa ativou o modo lenda! 📈🔥",
  "A tropa zerou o game das vendas! 😭💰",
  "A tropa fez o cliente dizer sim! ✅💰",
  "A tropa transformou conversa em Pix! ✈️💸",
  "O cria quer ir pra Dubai! ✅💰",
  "O cria vai morar em Dubai! 😎💸",
  "O cria tá mirando Dubai! 👀💰",
  "O cria já escolheu o hotel em Dubai! 🤑",
  "O cria quer jantar em Dubai! 😂💸",
  "O cria vai tirar foto em Dubai! 🏆",
  "O cria quer andar de Lambo! 💸💸💸",
  "O cria vai comprar um jatinho! 👀💰",
  "O cria quer morar numa mansão! ✅💰",
  "O cria vai virar milionário! 👀💰",
  "O cria tá faturando igual louco! 💸💸💸",
  "O cria fez o Pix cantar! 🚀",
  "O cria deu green de novo! 😎💸",
  "O cria vendeu sem fazer força! 🔥",
  "O cria fechou mais uma! 📈🔥",
  "O cria tá impossível hoje! 😎💸",
  "O cria ativou o modo lenda! 😭💰",
  "O cria zerou o game das vendas! ✅💰",
  "O cria fez o cliente dizer sim! 🚀",
  "O cria transformou conversa em Pix! 😂💸",
  "O moleque quer ir pra Dubai! 👀💰",
  "O moleque vai morar em Dubai! 💸💸💸",
  "O moleque tá mirando Dubai! 📈🔥",
  "O moleque já escolheu o hotel em Dubai! 👀💰",
  "O moleque quer jantar em Dubai! 🚀",
  "O moleque vai tirar foto em Dubai! ✅💰",
  "O moleque quer andar de Lambo! 😭💰",
  "O moleque vai comprar um jatinho! 😭💰",
  "O moleque quer morar numa mansão! 😂💸",
  "O moleque vai virar milionário! 🏆",
  "O moleque tá faturando igual louco! 🔥",
  "O moleque fez o Pix cantar! 💸💸💸",
  "O moleque deu green de novo! 🔥",
  "O moleque vendeu sem fazer força! 👀💰",
  "O moleque fechou mais uma! 🏆",
  "O moleque tá impossível hoje! ✈️💸",
  "O moleque ativou o modo lenda! 🤑",
  "O moleque zerou o game das vendas! 😭💰",
  "O moleque fez o cliente dizer sim! 😂💸",
  "O moleque transformou conversa em Pix! ✅💰",
  "A firma quer ir pra Dubai! 💸💸💸",
  "A firma vai morar em Dubai! 💸💸💸",
  "A firma tá mirando Dubai! 📈🔥",
  "A firma já escolheu o hotel em Dubai! 💸💸💸",
  "A firma quer jantar em Dubai! ✅💰",
  "A firma vai tirar foto em Dubai! 👀💰",
  "A firma quer andar de Lambo! ✅💰",
  "A firma vai comprar um jatinho! 👀💰",
  "A firma quer morar numa mansão! 😭💰",
  "A firma vai virar milionário! 😭💰",
  "A firma tá faturando igual louco! 🚀",
  "A firma fez o Pix cantar! 👀💰",
  "A firma deu green de novo! 📈🔥",
  "A firma vendeu sem fazer força! 🤑",
  "A firma fechou mais uma! 😭💰",
  "A firma tá impossível hoje! ✈️💸",
  "A firma ativou o modo lenda! 📈🔥",
  "A firma zerou o game das vendas! 📈🔥",
  "A firma fez o cliente dizer sim! 🚀",
  "A firma transformou conversa em Pix! 🤑",
  "O patrão mirim quer ir pra Dubai! ✅💰",
  "O patrão mirim vai morar em Dubai! 🤑",
  "O patrão mirim tá mirando Dubai! 👀💰",
  "O patrão mirim já escolheu o hotel em Dubai! 🚀",
  "O patrão mirim quer jantar em Dubai! 📈🔥",
  "O patrão mirim vai tirar foto em Dubai! 🏆",
  "O patrão mirim quer andar de Lambo! 🤑",
  "O patrão mirim vai comprar um jatinho! 💸💸💸",
  "O patrão mirim quer morar numa mansão! ✈️💸",
  "O patrão mirim vai virar milionário! 👀💰",
  "O patrão mirim tá faturando igual louco! 💸💸💸",
  "O patrão mirim fez o Pix cantar! 🔥",
  "O patrão mirim deu green de novo! ✅💰",
  "O patrão mirim vendeu sem fazer força! 😭💰",
  "O patrão mirim fechou mais uma! 👀💰",
  "O patrão mirim tá impossível hoje! ✈️💸",
  "O patrão mirim ativou o modo lenda! 😎💸",
  "O patrão mirim zerou o game das vendas! 🚀",
  "O patrão mirim fez o cliente dizer sim! 🔥",
  "O patrão mirim transformou conversa em Pix! 📈🔥",
  "O vendedor nato quer ir pra Dubai! 😎💸",
  "O vendedor nato vai morar em Dubai! 🏆",
  "O vendedor nato tá mirando Dubai! 🏆",
  "O vendedor nato já escolheu o hotel em Dubai! 👀💰",
  "O vendedor nato quer jantar em Dubai! 😭💰",
  "O vendedor nato vai tirar foto em Dubai! 🔥",
  "O vendedor nato quer andar de Lambo! 👀💰",
  "O vendedor nato vai comprar um jatinho! 🏆",
  "O vendedor nato quer morar numa mansão! 😂💸",
  "O vendedor nato vai virar milionário! 🚀",
  "O vendedor nato tá faturando igual louco! 🔥",
  "O vendedor nato fez o Pix cantar! 🏆",
  "O vendedor nato deu green de novo! 😂💸",
  "O vendedor nato vendeu sem fazer força! 🚀",
  "O vendedor nato fechou mais uma! 📈🔥",
  "O vendedor nato tá impossível hoje! 🏆",
  "O vendedor nato ativou o modo lenda! 💸💸💸",
  "O vendedor nato zerou o game das vendas! 🤑",
  "O vendedor nato fez o cliente dizer sim! 🏆",
  "O vendedor nato transformou conversa em Pix! 😎💸",
  "A lenda quer ir pra Dubai! 🔥",
  "A lenda vai morar em Dubai! 😭💰",
  "A lenda tá mirando Dubai! 🔥",
  "A lenda já escolheu o hotel em Dubai! 🔥",
  "A lenda quer jantar em Dubai! 😎💸",
  "A lenda vai tirar foto em Dubai! 🤑",
  "A lenda quer andar de Lambo! 😎💸",
  "A lenda vai comprar um jatinho! ✈️💸",
  "A lenda quer morar numa mansão! 👀💰",
  "A lenda vai virar milionário! ✅💰",
  "A lenda tá faturando igual louco! 🔥",
  "A lenda fez o Pix cantar! 🚀",
  "A lenda deu green de novo! 🚀",
  "A lenda vendeu sem fazer força! ✈️💸",
  "A lenda fechou mais uma! 🔥",
  "A lenda tá impossível hoje! 🏆",
  "A lenda ativou o modo lenda! 😂💸",
  "A lenda zerou o game das vendas! 💸💸💸",
  "A lenda fez o cliente dizer sim! ✅💰",
  "A lenda transformou conversa em Pix! ✅💰",
  "O terror do Pix quer ir pra Dubai! 💸💸💸",
  "O terror do Pix vai morar em Dubai! 🔥",
  "O terror do Pix tá mirando Dubai! 📈🔥",
  "O terror do Pix já escolheu o hotel em Dubai! 😂💸",
  "O terror do Pix quer jantar em Dubai! ✅💰",
  "O terror do Pix vai tirar foto em Dubai! 🤑",
  "O terror do Pix quer andar de Lambo! 🤑",
  "O terror do Pix vai comprar um jatinho! 📈🔥",
  "O terror do Pix quer morar numa mansão! ✈️💸",
  "O terror do Pix vai virar milionário! 👀💰",
  "O terror do Pix tá faturando igual louco! 🤑",
  "O terror do Pix fez o Pix cantar! 😂💸",
  "O terror do Pix deu green de novo! 🏆",
  "O terror do Pix vendeu sem fazer força! 🏆",
  "O terror do Pix fechou mais uma! 🏆",
  "O terror do Pix tá impossível hoje! 🏆",
  "O terror do Pix ativou o modo lenda! 😭💰",
  "O terror do Pix zerou o game das vendas! 👀💰",
  "O terror do Pix fez o cliente dizer sim! 🤑",
  "O terror do Pix transformou conversa em Pix! 🏆",
  "O rei do fechamento quer ir pra Dubai! ✈️💸",
  "O rei do fechamento vai morar em Dubai! 😎💸",
  "O rei do fechamento tá mirando Dubai! 😭💰",
  "O rei do fechamento já escolheu o hotel em Dubai! 😎💸",
  "O rei do fechamento quer jantar em Dubai! 👀💰",
  "O rei do fechamento vai tirar foto em Dubai! 🔥",
  "O rei do fechamento quer andar de Lambo! 😭💰",
  "O rei do fechamento vai comprar um jatinho! 💸💸💸",
  "O rei do fechamento quer morar numa mansão! ✅💰",
  "O rei do fechamento vai virar milionário! ✈️💸",
  "O rei do fechamento tá faturando igual louco! 😭💰",
  "O rei do fechamento fez o Pix cantar! ✈️💸",
  "O rei do fechamento deu green de novo! ✅💰",
  "O rei do fechamento vendeu sem fazer força! 🔥",
  "O rei do fechamento fechou mais uma! 😂💸",
  "O rei do fechamento tá impossível hoje! 😭💰",
  "O rei do fechamento ativou o modo lenda! 💸💸💸",
  "O rei do fechamento zerou o game das vendas! ✅💰",
  "O rei do fechamento fez o cliente dizer sim! ✈️💸",
  "O rei do fechamento transformou conversa em Pix! 😭💰",
  "A máquina de vender quer ir pra Dubai! 😎💸",
  "A máquina de vender vai morar em Dubai! ✅💰",
  "A máquina de vender tá mirando Dubai! 🏆",
  "A máquina de vender já escolheu o hotel em Dubai! 🔥",
  "A máquina de vender quer jantar em Dubai! 🤑",
  "A máquina de vender vai tirar foto em Dubai! 🚀",
  "A máquina de vender quer andar de Lambo! 💸💸💸",
  "A máquina de vender vai comprar um jatinho! ✅💰",
  "A máquina de vender quer morar numa mansão! 💸💸💸",
  "A máquina de vender vai virar milionário! 👀💰",
  "A máquina de vender tá faturando igual louco! 😭💰",
  "A máquina de vender fez o Pix cantar! 😭💰",
  "A máquina de vender deu green de novo! 👀💰",
  "A máquina de vender vendeu sem fazer força! 👀💰",
  "A máquina de vender fechou mais uma! 👀💰",
  "A máquina de vender tá impossível hoje! 👀💰",
  "A máquina de vender ativou o modo lenda! 🚀",
  "A máquina de vender zerou o game das vendas! 😭💰",
  "A máquina de vender fez o cliente dizer sim! 🔥",
  "A máquina de vender transformou conversa em Pix! 😭💰",
  "O caçador de cliente quer ir pra Dubai! 📈🔥",
  "O caçador de cliente vai morar em Dubai! 💸💸💸",
  "O caçador de cliente tá mirando Dubai! 📈🔥",
  "O caçador de cliente já escolheu o hotel em Dubai! 🚀",
  "O caçador de cliente quer jantar em Dubai! 👀💰",
  "O caçador de cliente vai tirar foto em Dubai! 📈🔥",
  "O caçador de cliente quer andar de Lambo! 🔥",
  "O caçador de cliente vai comprar um jatinho! 😂💸",
  "O caçador de cliente quer morar numa mansão! ✈️💸",
  "O caçador de cliente vai virar milionário! 😎💸",
  "O caçador de cliente tá faturando igual louco! 😂💸",
  "O caçador de cliente fez o Pix cantar! 💸💸💸",
  "O caçador de cliente deu green de novo! 🔥",
  "O caçador de cliente vendeu sem fazer força! 📈🔥",
  "O caçador de cliente fechou mais uma! 😂💸",
  "O caçador de cliente tá impossível hoje! ✈️💸",
  "O caçador de cliente ativou o modo lenda! 😂💸",
  "O caçador de cliente zerou o game das vendas! 🚀",
  "O caçador de cliente fez o cliente dizer sim! 🤑",
  "O caçador de cliente transformou conversa em Pix! 😭💰",
  "O menino do faturamento quer ir pra Dubai! 📈🔥",
  "O menino do faturamento vai morar em Dubai! 🚀",
  "O menino do faturamento tá mirando Dubai! 😂💸",
  "O menino do faturamento já escolheu o hotel em Dubai! 💸💸💸",
  "O menino do faturamento quer jantar em Dubai! 🔥",
  "O menino do faturamento vai tirar foto em Dubai! 💸💸💸",
  "O menino do faturamento quer andar de Lambo! 😎💸",
  "O menino do faturamento vai comprar um jatinho! 😂💸",
  "O menino do faturamento quer morar numa mansão! 😂💸",
  "O menino do faturamento vai virar milionário! 😂💸",
  "O menino do faturamento tá faturando igual louco! 💸💸💸",
  "O menino do faturamento fez o Pix cantar! 🤑",
  "O menino do faturamento deu green de novo! 😎💸",
  "O menino do faturamento vendeu sem fazer força! ✅💰",
  "O menino do faturamento fechou mais uma! 😎💸",
  "O menino do faturamento tá impossível hoje! 😎💸",
  "O menino do faturamento ativou o modo lenda! 🏆",
  "O menino do faturamento zerou o game das vendas! 📈🔥",
  "O menino do faturamento fez o cliente dizer sim! 😎💸",
  "O menino do faturamento transformou conversa em Pix! 😎💸",
  "A elite do WhatsApp quer ir pra Dubai! 😂💸",
  "A elite do WhatsApp vai morar em Dubai! 👀💰",
  "A elite do WhatsApp tá mirando Dubai! 💸💸💸",
  "A elite do WhatsApp já escolheu o hotel em Dubai! 📈🔥",
  "A elite do WhatsApp quer jantar em Dubai! ✈️💸",
  "A elite do WhatsApp vai tirar foto em Dubai! ✈️💸",
  "A elite do WhatsApp quer andar de Lambo! 🚀",
  "A elite do WhatsApp vai comprar um jatinho! 👀💰",
  "A elite do WhatsApp quer morar numa mansão! 🚀",
  "A elite do WhatsApp vai virar milionário! 😎💸",
  "A elite do WhatsApp tá faturando igual louco! 📈🔥",
  "A elite do WhatsApp fez o Pix cantar! ✅💰",
  "A elite do WhatsApp deu green de novo! 💸💸💸",
  "A elite do WhatsApp vendeu sem fazer força! 👀💰",
  "A elite do WhatsApp fechou mais uma! 📈🔥",
  "A elite do WhatsApp tá impossível hoje! 💸💸💸",
  "A elite do WhatsApp ativou o modo lenda! 💸💸💸",
  "A elite do WhatsApp zerou o game das vendas! 😭💰",
  "A elite do WhatsApp fez o cliente dizer sim! 😎💸",
  "A elite do WhatsApp transformou conversa em Pix! 😭💰",
  "O dono do green quer ir pra Dubai! 😎💸",
  "O dono do green vai morar em Dubai! 👀💰",
  "O dono do green tá mirando Dubai! 😎💸",
  "O dono do green já escolheu o hotel em Dubai! 💸💸💸",
  "O dono do green quer jantar em Dubai! 😎💸",
  "O dono do green vai tirar foto em Dubai! 👀💰",
  "O dono do green quer andar de Lambo! ✅💰",
  "O dono do green vai comprar um jatinho! ✅💰",
  "O dono do green quer morar numa mansão! ✈️💸",
  "O dono do green vai virar milionário! 👀💰",
  "O dono do green tá faturando igual louco! 🤑",
  "O dono do green fez o Pix cantar! 💸💸💸",
  "O dono do green deu green de novo! 🤑",
  "O dono do green vendeu sem fazer força! 😭💰",
  "O dono do green fechou mais uma! 🤑",
  "O dono do green tá impossível hoje! 😭💰",
  "O dono do green ativou o modo lenda! 🏆",
  "O dono do green zerou o game das vendas! 📈🔥",
  "O dono do green fez o cliente dizer sim! 😎💸",
  "O dono do green transformou conversa em Pix! 👀💰",
  "O pesadelo da concorrência quer ir pra Dubai! 🔥",
  "O pesadelo da concorrência vai morar em Dubai! 🏆",
  "O pesadelo da concorrência tá mirando Dubai! 🤑",
  "O pesadelo da concorrência já escolheu o hotel em Dubai! 💸💸💸",
  "O pesadelo da concorrência quer jantar em Dubai! 😭💰",
  "O pesadelo da concorrência vai tirar foto em Dubai! 📈🔥",
  "O pesadelo da concorrência quer andar de Lambo! 🏆",
  "O pesadelo da concorrência vai comprar um jatinho! 👀💰",
  "O pesadelo da concorrência quer morar numa mansão! 🏆",
  "O pesadelo da concorrência vai virar milionário! 📈🔥",
  "O pesadelo da concorrência tá faturando igual louco! 😭💰",
  "O pesadelo da concorrência fez o Pix cantar! 📈🔥",
  "O pesadelo da concorrência deu green de novo! 🔥",
  "O pesadelo da concorrência vendeu sem fazer força! 🔥",
  "O pesadelo da concorrência fechou mais uma! 🔥",
  "O pesadelo da concorrência tá impossível hoje! ✈️💸",
  "O pesadelo da concorrência ativou o modo lenda! 🔥",
  "O pesadelo da concorrência zerou o game das vendas! ✅💰",
  "O pesadelo da concorrência fez o cliente dizer sim! 👀💰",
  "O pesadelo da concorrência transformou conversa em Pix! 🤑",
  "O fenômeno quer ir pra Dubai! 🔥",
  "O fenômeno vai morar em Dubai! ✅💰",
  "O fenômeno tá mirando Dubai! ✅💰",
  "O fenômeno já escolheu o hotel em Dubai! 👀💰",
  "O fenômeno quer jantar em Dubai! 🤑",
  "O fenômeno vai tirar foto em Dubai! 💸💸💸",
  "O fenômeno quer andar de Lambo! 🔥",
  "O fenômeno vai comprar um jatinho! 😂💸",
  "O fenômeno quer morar numa mansão! 😂💸",
  "O fenômeno vai virar milionário! 🔥",
  "O fenômeno tá faturando igual louco! ✈️💸",
  "O fenômeno fez o Pix cantar! ✈️💸",
  "O fenômeno deu green de novo! 📈🔥",
  "O fenômeno vendeu sem fazer força! 🤑",
  "O fenômeno fechou mais uma! 😭💰",
  "O fenômeno tá impossível hoje! 😂💸",
  "O fenômeno ativou o modo lenda! 📈🔥",
  "O fenômeno zerou o game das vendas! 🔥",
  "O fenômeno fez o cliente dizer sim! 🏆",
  "O fenômeno transformou conversa em Pix! 😎💸",
  "A besta enjaulada quer ir pra Dubai! 😎💸",
  "A besta enjaulada vai morar em Dubai! ✈️💸",
  "A besta enjaulada tá mirando Dubai! 🚀",
  "A besta enjaulada já escolheu o hotel em Dubai! 😎💸",
  "A besta enjaulada quer jantar em Dubai! 🚀",
  "A besta enjaulada vai tirar foto em Dubai! 😂💸",
  "A besta enjaulada quer andar de Lambo! 😎💸",
  "A besta enjaulada vai comprar um jatinho! ✅💰",
  "A besta enjaulada quer morar numa mansão! 💸💸💸",
  "A besta enjaulada vai virar milionário! 🚀",
  "A besta enjaulada tá faturando igual louco! 😂💸",
  "A besta enjaulada fez o Pix cantar! 🏆",
  "A besta enjaulada deu green de novo! 🔥",
  "A besta enjaulada vendeu sem fazer força! ✈️💸",
  "A besta enjaulada fechou mais uma! 📈🔥",
  "A besta enjaulada tá impossível hoje! 💸💸💸",
  "A besta enjaulada ativou o modo lenda! 👀💰",
  "A besta enjaulada zerou o game das vendas! 🤑",
  "A besta enjaulada fez o cliente dizer sim! ✅💰",
  "A besta enjaulada transformou conversa em Pix! 😂💸",
  "O campeão do Pix quer ir pra Dubai! 🏆",
  "O campeão do Pix vai morar em Dubai! 😂💸",
  "O campeão do Pix tá mirando Dubai! 🔥",
  "O campeão do Pix já escolheu o hotel em Dubai! 😂💸",
  "O campeão do Pix quer jantar em Dubai! 🔥",
  "O campeão do Pix vai tirar foto em Dubai! 😂💸",
  "O campeão do Pix quer andar de Lambo! 😂💸",
  "O campeão do Pix vai comprar um jatinho! ✈️💸",
  "O campeão do Pix quer morar numa mansão! 👀💰",
  "O campeão do Pix vai virar milionário! 🔥",
  "O campeão do Pix tá faturando igual louco! ✅💰",
  "O campeão do Pix fez o Pix cantar! ✈️💸",
  "O campeão do Pix deu green de novo! 🔥",
  "O campeão do Pix vendeu sem fazer força! 🔥",
  "O campeão do Pix fechou mais uma! 🔥",
  "O campeão do Pix tá impossível hoje! 👀💰",
  "O campeão do Pix ativou o modo lenda! ✅💰",
  "O campeão do Pix zerou o game das vendas! 📈🔥",
  "O campeão do Pix fez o cliente dizer sim! 😭💰",
  "O campeão do Pix transformou conversa em Pix! 😂💸",
  "Os guri quer comprar uma Lambo em Dubai! ✈️💸",
  "Os guri quer morar numa mansão em Dubai! ✈️💸",
  "Os guri quer ter um jatinho em Dubai! ✈️💸",
  "Os guri quer andar de iate em Dubai! ✈️💸",
  "Os guri quer comer rodízio todo dia em Dubai! ✈️💸",
  "Os guri quer aposentar a mãe em Dubai! ✈️💸",
  "Os guri quer comprar um PC monstro em Dubai! ✈️💸",
  "Os guri quer ter uma piscina infinita em Dubai! ✈️💸",
  "Os guri quer viajar sem olhar preço em Dubai! ✈️💸",
  "Os guri quer virar dono do prédio em Dubai! ✈️💸",
  "Os guri quer comprar uma Lambo em Miami! ✈️💸",
  "Os guri quer morar numa mansão em Miami! ✈️💸",
  "Os guri quer ter um jatinho em Miami! ✈️💸",
  "Os guri quer andar de iate em Miami! ✈️💸",
  "Os guri quer comer rodízio todo dia em Miami! ✈️💸",
  "Os guri quer aposentar a mãe em Miami! ✈️💸",
  "Os guri quer comprar um PC monstro em Miami! ✈️💸",
  "Os guri quer ter uma piscina infinita em Miami! ✈️💸",
  "Os guri quer viajar sem olhar preço em Miami! ✈️💸",
  "Os guri quer virar dono do prédio em Miami! ✈️💸",
  "Os guri quer comprar uma Lambo em Paris! ✈️💸",
  "Os guri quer morar numa mansão em Paris! ✈️💸",
  "Os guri quer ter um jatinho em Paris! ✈️💸",
  "Os guri quer andar de iate em Paris! ✈️💸",
  "Os guri quer comer rodízio todo dia em Paris! ✈️💸",
  "Os guri quer aposentar a mãe em Paris! ✈️💸",
  "Os guri quer comprar um PC monstro em Paris! ✈️💸",
  "Os guri quer ter uma piscina infinita em Paris! ✈️💸",
  "Os guri quer viajar sem olhar preço em Paris! ✈️💸",
  "Os guri quer virar dono do prédio em Paris! ✈️💸",
  "Os guri quer comprar uma Lambo em Nova York! ✈️💸",
  "Os guri quer morar numa mansão em Nova York! ✈️💸",
  "Os guri quer ter um jatinho em Nova York! ✈️💸",
  "Os guri quer andar de iate em Nova York! ✈️💸",
  "Os guri quer comer rodízio todo dia em Nova York! ✈️💸",
  "Os guri quer aposentar a mãe em Nova York! ✈️💸",
  "Os guri quer comprar um PC monstro em Nova York! ✈️💸",
  "Os guri quer ter uma piscina infinita em Nova York! ✈️💸",
  "Os guri quer viajar sem olhar preço em Nova York! ✈️💸",
  "Os guri quer virar dono do prédio em Nova York! ✈️💸",
  "Os guri quer comprar uma Lambo em Las Vegas! ✈️💸",
  "Os guri quer morar numa mansão em Las Vegas! ✈️💸",
  "Os guri quer ter um jatinho em Las Vegas! ✈️💸",
  "Os guri quer andar de iate em Las Vegas! ✈️💸",
  "Os guri quer comer rodízio todo dia em Las Vegas! ✈️💸",
  "Os guri quer aposentar a mãe em Las Vegas! ✈️💸",
  "Os guri quer comprar um PC monstro em Las Vegas! ✈️💸",
  "Os guri quer ter uma piscina infinita em Las Vegas! ✈️💸",
  "Os guri quer viajar sem olhar preço em Las Vegas! ✈️💸",
  "Os guri quer virar dono do prédio em Las Vegas! ✈️💸",
  "Os guri quer comprar uma Lambo em Mônaco! ✈️💸",
  "Os guri quer morar numa mansão em Mônaco! ✈️💸",
  "Os guri quer ter um jatinho em Mônaco! ✈️💸",
  "Os guri quer andar de iate em Mônaco! ✈️💸",
  "Os guri quer comer rodízio todo dia em Mônaco! ✈️💸",
  "Os guri quer aposentar a mãe em Mônaco! ✈️💸",
  "Os guri quer comprar um PC monstro em Mônaco! ✈️💸",
  "Os guri quer ter uma piscina infinita em Mônaco! ✈️💸",
  "Os guri quer viajar sem olhar preço em Mônaco! ✈️💸",
  "Os guri quer virar dono do prédio em Mônaco! ✈️💸",
  "Os guri quer comprar uma Lambo em Londres! ✈️💸",
  "Os guri quer morar numa mansão em Londres! ✈️💸",
  "Os guri quer ter um jatinho em Londres! ✈️💸",
  "Os guri quer andar de iate em Londres! ✈️💸",
  "Os guri quer comer rodízio todo dia em Londres! ✈️💸",
  "Os guri quer aposentar a mãe em Londres! ✈️💸",
  "Os guri quer comprar um PC monstro em Londres! ✈️💸",
  "Os guri quer ter uma piscina infinita em Londres! ✈️💸",
  "Os guri quer viajar sem olhar preço em Londres! ✈️💸",
  "Os guri quer virar dono do prédio em Londres! ✈️💸",
  "Os guri quer comprar uma Lambo em Tóquio! ✈️💸",
  "Os guri quer morar numa mansão em Tóquio! ✈️💸",
  "Os guri quer ter um jatinho em Tóquio! ✈️💸",
  "Os guri quer andar de iate em Tóquio! ✈️💸",
  "Os guri quer comer rodízio todo dia em Tóquio! ✈️💸",
  "Os guri quer aposentar a mãe em Tóquio! ✈️💸",
  "Os guri quer comprar um PC monstro em Tóquio! ✈️💸",
  "Os guri quer ter uma piscina infinita em Tóquio! ✈️💸",
  "Os guri quer viajar sem olhar preço em Tóquio! ✈️💸",
  "Os guri quer virar dono do prédio em Tóquio! ✈️💸",
  "Os guri quer comprar uma Lambo em Maldivas! ✈️💸",
  "Os guri quer morar numa mansão em Maldivas! ✈️💸",
  "Os guri quer ter um jatinho em Maldivas! ✈️💸",
  "Os guri quer andar de iate em Maldivas! ✈️💸",
  "Os guri quer comer rodízio todo dia em Maldivas! ✈️💸",
  "Os guri quer aposentar a mãe em Maldivas! ✈️💸",
  "Os guri quer comprar um PC monstro em Maldivas! ✈️💸",
  "Os guri quer ter uma piscina infinita em Maldivas! ✈️💸",
  "Os guri quer viajar sem olhar preço em Maldivas! ✈️💸",
  "Os guri quer virar dono do prédio em Maldivas! ✈️💸",
  "Os guri quer comprar uma Lambo em Balneário! ✈️💸",
  "Os guri quer morar numa mansão em Balneário! ✈️💸",
  "Os guri quer ter um jatinho em Balneário! ✈️💸",
  "Os guri quer andar de iate em Balneário! ✈️💸",
  "Os guri quer comer rodízio todo dia em Balneário! ✈️💸",
  "Os guri quer aposentar a mãe em Balneário! ✈️💸",
  "Os guri quer comprar um PC monstro em Balneário! ✈️💸",
  "Os guri quer ter uma piscina infinita em Balneário! ✈️💸",
  "Os guri quer viajar sem olhar preço em Balneário! ✈️💸",
  "Os guri quer virar dono do prédio em Balneário! ✈️💸",
  "Os guri quer comprar uma Lambo em Gramado! ✈️💸",
  "Os guri quer morar numa mansão em Gramado! ✈️💸",
  "Os guri quer ter um jatinho em Gramado! ✈️💸",
  "Os guri quer andar de iate em Gramado! ✈️💸",
  "Os guri quer comer rodízio todo dia em Gramado! ✈️💸",
  "Os guri quer aposentar a mãe em Gramado! ✈️💸",
  "Os guri quer comprar um PC monstro em Gramado! ✈️💸",
  "Os guri quer ter uma piscina infinita em Gramado! ✈️💸",
  "Os guri quer viajar sem olhar preço em Gramado! ✈️💸",
  "Os guri quer virar dono do prédio em Gramado! ✈️💸",
  "Os guri quer comprar uma Lambo em Fernando de Noronha! ✈️💸",
  "Os guri quer morar numa mansão em Fernando de Noronha! ✈️💸",
  "Os guri quer ter um jatinho em Fernando de Noronha! ✈️💸",
  "Os guri quer andar de iate em Fernando de Noronha! ✈️💸",
  "Os guri quer comer rodízio todo dia em Fernando de Noronha! ✈️💸",
  "Os guri quer aposentar a mãe em Fernando de Noronha! ✈️💸",
  "Os guri quer comprar um PC monstro em Fernando de Noronha! ✈️💸",
  "Os guri quer ter uma piscina infinita em Fernando de Noronha! ✈️💸",
  "Os guri quer viajar sem olhar preço em Fernando de Noronha! ✈️💸",
  "Os guri quer virar dono do prédio em Fernando de Noronha! ✈️💸",
] as const;

const CONFETTI_COLORS = ["#22d3ee", "#38bdf8", "#818cf8", "#a855f7", "#e879f9", "#facc15", "#ffffff"];

type ConfettiPiece = {
  left: number;
  delay: number;
  duration: number;
  drift: number;
  rotation: number;
  size: number;
  color: string;
  round: boolean;
};

function makeConfetti(seed: number): ConfettiPiece[] {
  // Pseudoaleatório determinístico: a festa muda por venda, sem
  // divergência entre renderizações do mesmo painel.
  let state = Math.max(1, Math.floor(seed * 1000) % 2147483646);
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  return Array.from({ length: 72 }, (_, i) => ({
    left: next() * 100,
    delay: next() * 0.85,
    duration: 2.7 + next() * 1.9,
    drift: -90 + next() * 180,
    rotation: 360 + next() * 720,
    size: 5 + next() * 7,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    round: next() > 0.68,
  }));
}

const MONEY_GLYPHS = ["💸", "🪙", "💵", "💰", "🤑", "💸", "🪙", "💵"];

type MoneyPiece = {
  glyph: string; left: number; delay: number; duration: number;
  sway: number; rotation: number; size: number;
};

/** Chuva de dinheiro caindo na conta: notas e moedas balançando. */
function makeMoneyRain(seed: number): MoneyPiece[] {
  let state = Math.max(1, Math.floor(seed * 7919) % 2147483646);
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  return Array.from({ length: 44 }, (_, i) => ({
    glyph: MONEY_GLYPHS[i % MONEY_GLYPHS.length],
    left: next() * 100,
    delay: next() * 1.6,
    duration: 2.6 + next() * 2.2,
    sway: 24 + next() * 70,
    rotation: -260 + next() * 520,
    size: 20 + next() * 26,
  }));
}

export default function SaleCelebration({
  sale,
  total,
  onClose,
  onRegisterAnother,
}: {
  sale: Sale;
  total?: number;
  onClose: () => void;
  onRegisterAnother: () => void;
}) {
  const [phraseIndex, setPhraseIndex] = useState(() => Math.floor(Math.random() * SALE_PHRASES.length));
  const closeRef = useRef<HTMLButtonElement>(null);
  const phrase = SALE_PHRASES[phraseIndex];
  const moneyRain = useMemo(
    () => makeMoneyRain(sale.amount + sale.client.length * 13 + sale.date.length),
    [sale.amount, sale.client.length, sale.date],
  );
  const confetti = useMemo(
    () => makeConfetti(sale.amount + sale.client.length + sale.date.replaceAll("-", "").length),
    [sale.amount, sale.client.length, sale.date],
  );

  useEffect(() => {
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      || document.documentElement.classList.contains("no-motion");
    if (reduced) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setPhraseIndex((current) => (current + 1) % SALE_PHRASES.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className="sale-celebration"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sale-celebration-title"
      aria-describedby="sale-celebration-phrase"
    >
      <button type="button" className="sale-celebration-backdrop" aria-label="Fechar celebração" onClick={onClose} />
      <div className="sale-confetti" aria-hidden="true">
        {confetti.map((piece, index) => (
          <span
            key={index}
            className={piece.round ? "sale-confetti-piece is-round" : "sale-confetti-piece"}
            style={{
              left: `${piece.left}%`,
              width: piece.size,
              height: piece.round ? piece.size : piece.size * 0.45,
              backgroundColor: piece.color,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              "--confetti-drift": `${piece.drift}px`,
              "--confetti-rotation": `${piece.rotation}deg`,
            } as React.CSSProperties}
          />
        ))}
      </div>

      <div className="sale-money-rain" aria-hidden="true">
        {moneyRain.map((piece, index) => (
          <span
            key={index}
            className="sale-money-piece"
            style={{
              left: `${piece.left}%`,
              fontSize: piece.size,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              "--money-sway": `${piece.sway}px`,
              "--money-rotation": `${piece.rotation}deg`,
            } as React.CSSProperties}
          >
            {piece.glyph}
          </span>
        ))}
      </div>

      <section className="sale-celebration-panel">
        <div className="sale-celebration-aurora" aria-hidden="true" />
        <button
          ref={closeRef}
          type="button"
          className="sale-celebration-close"
          aria-label="Fechar"
          onClick={onClose}
        >
          ×
        </button>

        <div className="sale-celebration-content">
          <div className="sale-celebration-badge" aria-hidden="true">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="m4 12.5 5 5L20 6.5" />
            </svg>
            <span className="sale-celebration-ring" />
            <span className="sale-celebration-ring sale-celebration-ring-2" />
          </div>

          <p className="sale-celebration-eyebrow">AURORA AI · VENDA REGISTRADA</p>
          <h2 id="sale-celebration-title" className="sale-celebration-title">NOVA VENDA!</h2>
          <p className="sale-celebration-amount mono">{brl(sale.amount)}</p>

          <div className="sale-celebration-meta" aria-label="Detalhes da venda">
            <span><small>Cliente</small><strong>{sale.client}</strong></span>
            <span><small>Data</small><strong>{fmtDateBr(sale.date)}</strong></span>
            {typeof total === "number" && total > 0 && (
              <span className="sale-celebration-balance">
                <small>💰 Saldo faturado · dinheiro caindo na conta</small>
                <strong>
                  <AnimatedNumber value={total} from={Math.max(0, total - sale.amount)} duration={1600} format={brl} />
                  <em className="sale-celebration-plus">+{brl(sale.amount)}</em>
                </strong>
              </span>
            )}
          </div>

          <blockquote id="sale-celebration-phrase" key={phraseIndex} className="sale-celebration-phrase">
            “{phrase}”
          </blockquote>
          <div className="sale-celebration-actions">
            <Link href="/sales" className="btn sale-celebration-primary" onClick={onClose}>
              Ver Sales
            </Link>
            <button type="button" className="btn-ghost sale-celebration-secondary" onClick={onRegisterAnother}>
              Registrar outra
            </button>
            <button type="button" className="sale-celebration-dismiss" onClick={onClose}>
              Fechar
            </button>
          </div>

        </div>
      </section>
    </div>
  );
}
