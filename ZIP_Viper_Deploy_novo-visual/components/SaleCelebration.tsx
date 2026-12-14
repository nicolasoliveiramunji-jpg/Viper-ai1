"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { brl, fmtDateBr, type Sale } from "../lib/stats";
import AnimatedNumber from "./ui/AnimatedNumber";
import { loadYouTubeApi, type YouTubePlayer } from "../lib/youtube";
import { sound } from "../lib/sound";

/**
 * 549 frases meme de celebração, em 5 temas (Dubai/luxo, Pix/mãe/contas,
 * comida/CLT/escola, game/futebol/crush/sogra, cliente/WhatsApp/green),
 * intercaladas na rotação. Estruturas variadas de propósito — nada de
 * matriz trocando sujeito/cidade na mesma frase.
 */
export const SALE_PHRASES = [
  "Vendeu! Minha cabeça já tá fazendo check-in em Dubai 🏨",
  "Plim! O Pix caiu e eu quase beijei a tela do celular 😭💸",
  "Vendi! Hoje o miojo vai ter ovo E queijo, tá? 🍜",
  "VENDEU! O vizinho que ria agora pede o Wi-Fi emprestado 😂",
  "Ele falou \"sim\" e eu já ouvi o Pix caindo na minha cabeça 💸",
  "Alguém sabe onde estaciona um jatinho aqui perto? ✈️",
  "Mãe, olha esse comprovante antes que eu desmaie!",
  "Adeus, miojo cru na madrugada — agora é rodízio com refil.",
  "Placar final: Eu 1 x 0 Quem duvidou",
  "— Aceita cartão? — Aceito até abraço, só fecha logo!",
  "Eu, quietinho, já me vi numa mansão com piscina infinita",
  "Quem diria que meu cartão ia parar de ser só enfeite?",
  "Quem diria? Saí do miojo de galinha caipira pro churrasco de domingo. 🔥",
  "\"Não vai dar certo\" — falou a sogra antes do Pix cair",
  "Meu WhatsApp piscou e meu coração fez parkour",
  "Antes era ônibus lotado, depois virou escolha da cor da Lambo 🚗",
  "Ontem o saldo era R$0,47, hoje eu tô sorrindo igual rico.",
  "Pergunta séria: pizza grande ou duas médias? Vendeu, eu posso.",
  "Crush visualizou, ignorou... até ver a notificação de venda 💸",
  "Antes: \"vou pensar\". Depois: \"manda o link\" 😭🔥",
  "Imagina só: Pix na conta e iate nos planos 🛥️",
  "\"Filho, vendeu?\" — \"Vendi, mãe, agora lavo a louça feliz.\"",
  "Eu: \"Mãe, pede pizza.\" Ela: \"Com que dinheiro?\" Eu: \"Vendi.\"",
  "GG! Derrotei o chefão chamado boleto vencido",
  "O concorrente postou promoção, eu postei cliente fechando",
  "Pix caiu e meu cérebro já pediu champanhe no hotel 🍾",
  "Banco me oferecendo limite? O jogo virou, papai.",
  "Antes: contando moeda pro miojo. Depois: escolhendo o corte da picanha.",
  "Antes: zerado. Depois: vendendo até no domingo",
  "Gráfico subiu tanto que pediu escada",
  "Três palavras: Dubai, luxo, eu. Nessa ordem mesmo",
  "Boleto, hoje você não vai me humilhar.",
  "Miojo olhou pra mim e disse: \"foi bom enquanto durou\".",
  "Gol aos 45 do segundo tempo e a torcida é minha mãe gritando",
  "GREEN! E nem era jogo, era minha conta",
  "Adivinha quem vai fingir que nasceu rico? 😎",
  "Caiu o Pix e eu já me senti dono da rua inteira.",
  "Rodízio japonês, me aguarde: a venda caiu e eu vou sem pressa. 🍣",
  "Alguém avisa meu ex-chefe que o \"sonhador\" faturou?",
  "Sonhei que comprei um helicóptero só pra ir na padaria 🚁",
  "Fechou a venda, sumiu a humildade temporariamente",
  "Aluguel pago sem pedir emprestado pra ninguém, amém 🙏",
  "Caso venda todo dia assim, meu estômago vira sócio da pizzaria.",
  "Level up: saí do tutorial e entrei no modo empresário 🎮",
  "Quem mais treme quando o cliente visualiza e não responde?",
  "Me belisca: já tô vendo vista pro Burj Khalifa 🇦🇪",
  "Se dinheiro não traz felicidade, esse Pix tá mentindo muito bem.",
  "Churrasco lá em casa hoje, e quem pagou foi um cliente que nem conheço.",
  "Sogra chamou de \"meu genro favorito\" do nada, estranho né?",
  "Notificação do WhatsApp ou declaração de amor? Hoje foi melhor",
  "Motor da Lambo já ronca na minha cabeça 🏎️",
  "Conferindo o extrato 14 vezes só pra acreditar que é verdade.",
  "Troquei o miojo com salsicha por pizza com borda recheada. Evolução. 😎",
  "Vizinho baixou o som pra ouvir minha comemoração",
  "Ele disse sim tão rápido que desconfiei de pegadinha",
  "Roteiro de hoje: vender, comemorar, cotar jatinho",
  "Minha mãe contando pra vizinha como se eu tivesse me formado.",
  "Sabe aquele miojo guardado pra emergência? Aposentou.",
  "Quem duvidou tá pedindo desconto agora, que fase",
  "Vendi dormindo, acordei me sentindo CEO de pijama",
  "Conta bancária subiu de classe sem avisar ✈️",
  "Cartão aprovado de primeira, que milagre foi esse?",
  "Vendeu tanto que até o garçom do rodízio já sabe meu nome.",
  "Pênalti convertido, Pix confirmado, coração tranquilo ⚽",
  "A concorrência copiou meu preço, mas não meu fechamento",
  "Quem diria que um Pix viraria passagem pra Dubai? 🎫",
  "Conta de luz, pode vir que eu tô armado.",
  "Hoje não tem miojo: tem pizza, tem sobremesa, tem dignidade.",
  "Minha crush respondeu em 2 minutos. Coincidência? Acho que não",
  "Esse gráfico tá subindo ou tá fugindo da pobreza?",
  "Sobe o som, que hoje tem suíte presidencial 🎶",
  "\"Quanto caiu?\" — \"O suficiente pra eu gritar no banheiro.\"",
  "Quando a venda cai, o churrasco acende sozinho.",
  "Respawnei depois de falir e voltei com loot de venda",
  "Verde na tela, sorriso na cara, boleto tremendo de medo",
  "Ostentação? Não, planejamento financeiro imaginário",
  "Igual gol nos acréscimos, só que em forma de Pix ⚽",
  "Eu, que vivia de miojo, agora discuto ponto da carne. 🥩",
  "Narração: ele driblou a crise, chutou e é caixa!",
  "Próxima meta: um iate chamado \"Foi no Pix\" ⛵",
  "Boleto no iate? A gente negocia depois 🛥️",
  "Antes eu devia pra todo mundo, agora pago à vista, quem sou eu?",
  "Pizza de calabresa > miojo requentado. E hoje eu escolho a primeira.",
  "\"Filho, você é um orgulho\" — mãe que ontem mandava arrumar emprego",
  "— É confiável? — Confia, já tô embrulhando seu sucesso",
  "Do sofá pra mansão, sem escala 🏡",
  "Celular vibrou, coração acelerou, era dinheiro chegando.",
  "Garçom: \"Rodízio completo?\" Eu: \"Completo, vendi hoje.\"",
  "Comparação rápida: ontem dúvida, hoje comprovante",
  "O \"sim\" dele veio com emoji, então vale o dobro",
  "Alô, recepção? Reserva a vista mais cara, por favor 📞",
  "Pai, segura essa notícia: vendi de novo!",
  "Tempero do miojo perdeu pra notificação de venda.",
  "O grupo da família silenciou depois que mandei o print",
  "WhatsApp apitou 3h da manhã e eu levantei igual bombeiro",
  "Cheiro de perfume importado nessa venda",
  "Fatura do cartão me olhando com respeito pela primeira vez.",
  "Contar que saí do miojo pra pizza artesanal ninguém acredita. Pois acredite.",
  "Troféu levantado na sala de casa, de pijama mesmo 🏆",
  "Ontem eu implorava atenção, hoje eles pedem orçamento",
  "Sumiu? Procura no rooftop de Dubai 🌃",
  "Será que o banco errou ou eu virei empresário mesmo?",
  "Farofa, vinagrete, churrasco e zero preocupação com a conta. 💸",
  "Bug no sistema? Não, é venda de verdade",
  "Se inveja matasse, meu concorrente já tinha me enterrado vivo",
  "Bolso agradece, imaginação já gastou tudo 💳",
  "Dignidade restaurada depois de pagar o aluguel em dia.",
  "Vender é bom, mas vender e pedir pizza sem olhar o preço é outro nível.",
  "Sogra fez bolo pra comemorar. Bolo. Pra mim.",
  "Subiu, subiu, subiu... meu gráfico virou foguete sem NASA 🚀",
  "Reflexo no espelho pediu óculos de grife 🕶️",
  "Vó já perguntando se dá pra comprar um bolo pra comemorar.",
  "Meu novo plano alimentar: menos miojo, mais rodízio.",
  "Vizinho: \"tá vendendo o quê aí?\" Eu: \"o que você não acreditou\"",
  "Green de novo? Tá virando rotina, que perigo gostoso",
  "Pergunta séria: Lambo combina com chinelo?",
  "Fugir do boleto era meu esporte, agora encaro ele de peito aberto.",
  "Geladeira tava vazia, a venda chegou, agora tem carne pra semana.",
  "VAR analisou e confirmou: foi venda legal",
  "Quero uma mansão com escorregador direto pra piscina",
  "Caviar nos sonhos, comemoração na vida real 🍽️",
  "\"Amor, caiu!\" — \"Caiu o quê?\" — \"Dinheiro, besta!\" 😂",
  "Sonhar com pizza é de quem come miojo; pedir é de quem vende.",
  "Crush mandou \"saudades\" depois de 3 meses sumida 👀",
  "Cliente fechou e eu fingi costume, mas por dentro gritei",
  "Notificação do Pix ou convite pra vida de luxo? 📱",
  "Notificação do Pix virou meu som favorito da vida.",
  "Noite de churrasco: miojo virou só acompanhamento.",
  "XP subiu, carteira subiu, autoestima explodiu",
  "\"Fechado!\" — duas sílabas que curam qualquer segunda-feira",
  "Mãe, arruma a mala que a gente vai pra Dubai 🧳",
  "Vencida e chorando no canto, a conta perdeu o poder sobre mim.",
  "Notificação de venda tem gosto de pizza saindo do forno. 🍕",
  "Quem chamava de golpe agora quer entrar no negócio",
  "Meu celular vibrou e eu já abri achando que era venda",
  "Um passo de cada vez... direto pro jatinho",
  "Desbloqueei uma fase nova, só que com dinheiro de verdade.",
  "Repetir pizza no rodízio hoje até o garçom cansar, porque vendi.",
  "Antes eu pedia fiado, hoje eu mando o link de pagamento",
  "Era venda. Eu sou profeta agora 🔮",
  "Meta era pagar boleto, virou mansão na cabeça 🎯",
  "Grupo da família já recebeu o print da venda, óbvio.",
  "Dividía miojo ontem, divido pizza hoje — e ainda sobra.",
  "Apita o árbitro: fim do jogo, vitória do corre",
  "Antes eu corria atrás, agora o WhatsApp corre por mim",
  "Comemora comigo ou fica vendo o iate partir? ⚓",
  "Planejando gastar tudo em dez minutos, alguém me segura.",
  "Acende a churrasqueira e chama todo mundo: vendeu!",
  "Mãe ligando pra tia só pra contar que vendi 📞",
  "O concorrente abaixou o preço, eu aumentei a confiança",
  "Caiu a venda, subiu a autoestima 🚀",
  "Cliente pagou uma vez, a família inteira comemorou junto.",
  "Luta aí, miojo: hoje é noite de rodízio.",
  "Speedrun de pobre pra vendedor em tempo recorde",
  "Gráfico verde combina com minha nova personalidade",
  "Já posso falar \"meu motorista\" sem rir?",
  "Limite do cartão subiu e minha autoestima foi junto.",
  "Refrigerante gelado, pizza grande e venda confirmada. Que dia.",
  "\"Você mudou\" — obrigado, foi o Pix que me mudou",
  "Vou comprar um carro que estaciona sozinho e ainda me elogia",
  "Dubai chamou, eu respondi: tô chegando 📲",
  "Falasse o Pix, ele diria: calma, campeão, você conseguiu.",
  "Vida me deu miojo, eu vendi e comprei churrasco. 🍖",
  "Vizinho espiando pela janela fingindo que tá varrendo",
  "Quem disse que milagre não chega por mensagem?",
  "Lista atualizada: pão, leite, Lambo 🛒",
  "Paguei o boleto antes do vencimento, anota aí esse momento histórico.",
  "Nada contra miojo, mas meu paladar subiu de cargo.",
  "Hat-trick de vendas e eu nem sou atacante",
  "Ele: \"sim\". Eu: abrindo champanhe imaginário 🍾",
  "Plim do Pix, pose de milionário 📸",
  "\"Belisca aqui, mãe, pra ver se eu tô sonhando.\"",
  "Sobremesa do rodízio garantida com essa venda.",
  "Sogra defendendo meu trabalho no almoço de domingo",
  "A venda caiu igual chuva em dia de calor: salvou tudo",
  "Sorte? Aqui é venda fechada mesmo",
  "Geladeira finalmente sem eco depois que o dinheiro entrou.",
  "Imagina sair do miojo sem graça pro rodízio sem limite? Aconteceu.",
  "Crush curtiu foto antiga de 2022. Entendi tudo",
  "Meu status no WhatsApp virou vitrine, meu bolso agradeceu",
  "Cinco estrelas no hotel, seis na minha alegria ⭐",
  "Achar dinheiro no bolso da calça perde pra essa sensação.",
  "Dúvida boa: churrasco, pizza ou rodízio? Venda no bolso decide.",
  "Missão cumprida sem usar cheat, só persistência",
  "Concorrência chorando no banho enquanto eu fecho no almoço",
  "Contava moedas, agora conto andares da mansão 🪙",
  "Nome limpo no banco e alma lavada, que alívio.",
  "Patrão, pode ficar com seu horário: vendi e vou almoçar sem pressa.",
  "Tabela atualizada: eu no topo, inveja rebaixada",
  "Esse pico no gráfico merece moldura na parede",
  "Brinde imaginário com taça de cristal, por favor 🥂",
  "Orando pro Pix cair ontem, orando pra cair outro hoje.",
  "CLT chorando, eu vendendo. Cada um com seu destino. 😂",
  "Duvidaram do produto, do preço e de mim. Erro triplo",
  "Green atrás de green, tô me sentindo plantação de dinheiro 🌱",
  "Iate balançou de tanta comemoração",
  "Tia já perguntando se fiquei rico, calma aí, tia.",
  "Colega: \"Não vai bater ponto?\" Eu: \"Meu ponto agora é vender.\"",
  "Conta no azul e o sorriso no rosto 😎",
  "Sonho absurdo do dia: mordomo só pra segurar meu café",
  "Silêncio, por favor: estou escolhendo meu jatinho 🤫",
  "Extrato verdinho é a obra de arte mais linda que já vi 💚",
  "Acordar 5h pro ônibus era antes; agora acordo com venda no celular.",
  "Ele tentou, caiu, levantou e vendeu. Que história, senhores!",
  "— Pode mandar? — Já mandei, já pagou, já sorri",
  "De novo?! Aí já é covardia com a pobreza 😭",
  "Sono tranquilo desbloqueado com o aluguel quitado.",
  "Mensagem do patrão respondida com print da venda.",
  "\"Quanto você tá ganhando?\" — pergunta nova do vizinho curioso",
  "O cliente disse sim e meu Wi-Fi até ficou mais rápido",
  "Plano B virou plano Dubai 🌴",
  "Fiado nunca mais, agora eu pago no Pix e saio andando.",
  "Vale-transporte pra quê, se a venda paga o Uber?",
  "Combo ativado: venda + notificação + dancinha na cozinha",
  "Notificação boa é aquela que vem com valor",
  "Luxo fosse crime, eu tava foragido hoje",
  "Passou o cartão sem aquela vergonha no caixa, vitória!",
  "Demissão? Não, obrigado: eu mesmo me promovi vendendo.",
  "Futebol é coletivo, mas essa venda eu fiz sozinho",
  "Segunda venda do dia e eu já tô falando igual empresário de filme",
  "Entrou a venda, saiu a vergonha de sonhar 🚪",
  "\"Golpe, filho?\" — \"Não, mãe, foi venda de verdade!\"",
  "Relógio de ponto não me assusta mais, notificação me acorda feliz.",
  "Sogra pedindo pra eu ensinar o filho dela. Plot twist!",
  "Eles têm desconto, eu tenho cliente fiel. Quem venceu?",
  "Tapete vermelho na recepção, por favor ❤️",
  "Abri a calculadora só pra sonhar com o saldo novo.",
  "Fase é CLT, caminho é venda. Falei e saí correndo. 🏃",
  "Antes era \"arruma um trabalho\", agora é \"me empresta um pouco\"",
  "Gráfico não mente, ele só esfrega na cara com elegância",
  "Rolê barato essa semana? Passo 🙅",
  "Luz, água e internet: façam fila que vou pagar uma por uma.",
  "Se o patrão soubesse quanto vendi hoje, pedia emprego pra mim.",
  "Crush: \"a gente podia sair\" Eu: \"agora eu posso pagar\"",
  "Verde, verde, verde... parece semáforo liberando minha vida",
  "Fogos no céu pra esse Pix, obrigado 🎆",
  "Final de novela perde feio pra emoção desse Pix.",
  "Reunião das 8h? Tô em reunião com meu futuro, vendendo.",
  "Checkpoint salvo: primeira venda desbloqueada 🔓",
  "Quero viajar pra Dubai só pra comprar pão de queijo caro",
  "Lambo ainda é sonho, mas o ronco já ouvi",
  "Empresário, segundo minha mãe falando pra todo mundo.",
  "Salário caiu? Não, venda caiu — e é melhor.",
  "Torcida adversária calou, quem duvidou sumiu do grupo",
  "Fechou! E eu nem precisei fazer dancinha no TikTok",
  "Desfilar é o novo andar por aqui 💃",
  "Fingindo costume por fora, soltando fogos por dentro 🎆",
  "Trabalhava pra enriquecer patrão, agora vendo pra me enriquecer.",
  "Pix caiu e até o cachorro comemorou latindo",
  "WhatsApp Business ou máquina de imprimir alegria?",
  "Diálogo interno: \"calma\" / \"mansão!\" / \"calmaaa\" 😂",
  "Outro Pix caindo hoje seria pedir demais?",
  "Bater meta do chefe ou bater minha meta? Adivinha qual escolhi.",
  "Modo carreira: contratado pela própria empresa",
  "O \"vou ver e te falo\" finalmente virou \"paguei\"",
  "Primeira classe na imaginação, sorriso no rosto 💺",
  "Rasguei o boleto simbolicamente e senti um alívio da porra.",
  "Aumento eu mesmo me dei hoje, vendendo. 💰",
  "\"Eu sempre acreditei\" — frase de quem nunca acreditou",
  "Antes: zero pedidos. Agora: fila no direct",
  "Futuro ligou: disse que tem iate esperando",
  "Aprovado pelo banco sem eu precisar implorar, surreal demais.",
  "Crachá pendurado, venda confirmada, liberdade batendo na porta.",
  "Vizinho estacionou longe só pra não ver minha moto nova",
  "Meu concorrente me bloqueou, sinal que tô no caminho certo 😎",
  "Wi-Fi ficou premium de tanta felicidade 📶",
  "Saldo chorava ontem, hoje ele sorri todo tímido.",
  "Chefe: \"Cadê você?\" Eu: \"Trabalhando pra mim, vendi.\"",
  "Escanteio cobrado direto pra conta bancária",
  "Subida tão bonita que devia virar papel de parede",
  "Visita a Dubai já marcada nos sonhos 🗓️",
  "Pizza hoje porque o aluguel já tá pago 🍕",
  "Férias de 30 dias é pouco pra quem vende todo dia.",
  "Sogra postou foto comigo no status. Status!",
  "Green confirmado, autoestima em 200%",
  "CEP imaginário acabou de mudar 📍",
  "Visita boa esse Pix: chegou sem avisar e alegrou tudo.",
  "Novo chefe: o cliente. E ele paga melhor.",
  "Diferença entre ontem e hoje? Um comprovante",
  "Próximo nível: relógio que custa mais que meu primeiro carro",
  "Licença, vou ali ser rico por cinco minutos",
  "Reunida a família só pra ver o comprovante, nova tradição.",
  "Aprendi a acordar cedo no CLT, a sonhar alto vendendo.",
  "Game over pra desculpa, play pra faturamento ▶️",
  "Cliente: \"quero\". Eu: \"já é seu, lenda\"",
  "Cliente financiou meu sonho de luxo sem saber 🤝",
  "Menor que meu medo ficou a fatura desse mês, graças a Deus.",
  "Hora extra pra patrão nunca mais; hora extra vendendo, sempre.",
  "Crush perguntou meu signo depois da venda. Aham",
  "A mensagem chegou, o medo saiu, a venda entrou",
  "Gritei? Foi comemoração, relaxa 📣",
  "Vender virou meu esporte favorito sem eu perceber.",
  "Ler e-mail do chefe ficou leve depois da venda.",
  "Cartão amarelo pra quem riu, vermelho pra quem debochou",
  "Se cada \"sim\" fosse um gol, eu já era artilheiro",
  "Lençol de hotel chique nos pensamentos de hoje 🛏️",
  "Dançando sozinho na cozinha porque caiu dinheiro na conta.",
  "Odeio CLT? Não. Amo vender mais.",
  "Vendi dormindo, acordei rico de esperança",
  "Meu WhatsApp tá mais movimentado que grupo de família no Natal",
  "Conta sorriu, eu sorri de volta 😁",
  "Verde na tela da notificação e meu coração errou a batida.",
  "Promoção negada ontem, venda aprovada hoje. Equilíbrio. ⚖️",
  "\"Passa o contato do fornecedor?\" — o duvidante, hoje",
  "Concorrência fez live, eu fiz caixa. Prioridades",
  "Jatinho ainda não, mas a atitude já é",
  "Mercado já virou lista na mão da minha mãe, calma mulher.",
  "Empresa do patrão de um lado, meu celular vendendo do outro.",
  "Antes/depois nível extremo: do \"e se\" pro \"já foi\"",
  "Gráfico subindo igual preço de ingresso em show lotado",
  "Abriu o portal do luxo por aqui 🌀",
  "Crédito finalmente trabalhando a meu favor, até que enfim.",
  "Segunda-feira sem medo: quem vende não teme a semana.",
  "Vizinho aumentou o muro, não aguentou ver meu sucesso",
  "Hoje o verde não é esperança, é extrato",
  "Playlist só de música de milionário agora 🎧",
  "Cabeça leve depois de pagar todas as contas.",
  "Vale-refeição é bom, mas venda pagando rodízio é melhor.",
  "Final de campeonato aqui em casa e eu sou o campeão",
  "Sonhei acordado com uma ilha particular e Wi-Fi bom 🏝️",
  "Do \"será?\" direto pra suíte master 🛎️",
  "\"Sobrou quanto?\" — \"Sobrou orgulho, mãe, muito orgulho.\"",
  "Assinei minha liberdade quando fiz a primeira venda.",
  "Sogra: \"esse menino vai longe\" Eu ouvindo da cozinha 🥹",
  "— Fecha comigo? — Já fechei, só falta você comemorar",
  "Print, moldura e parede da mansão pra essa",
  "Chuva no sertão esse Pix, chegou bem na hora de salvar.",
  "Depender de salário é esperar; depender de venda é avançar.",
  "Loot lendário dropou: cliente pagando à vista",
  "Ele aceitou a proposta e eu aceitei meu destino de rico",
  "Aplaudi o Pix de tão bonito que caiu 👏",
  "Moedas eu contava ontem, vendas eu conto hoje.",
  "Chefe chamou pra conversinha, eu tava comemorando venda.",
  "Quem duvidou tá no banco de reservas da minha vida",
  "Pix caiu, eu levantei da cadeira igual final de Copa",
  "Porto imaginário, iate pronto pra comemorar ⚓",
  "Parabéns do banco eu merecia receber, só acho.",
  "Uniforme guardado, pijama vestido, venda feita. Home office real. 🏠",
  "Crush mandou áudio de 1 minuto. Antes era só \"kkk\"",
  "Venda no domingo? Deus e o algoritmo trabalharam juntos",
  "Exagero nada: cor da Lambo já escolhida 🎨",
  "Ajudei em casa e ainda paguei o aluguel, orgulho define 🏠",
  "Contar dias é do salário; contar vendas é meu.",
  "Subi de elo: de curioso pra vendedor oficial",
  "O outro abaixou pra metade, eu vendi pelo dobro do respeito",
  "Segura essa energia, Dubai, tô chegando 🔥",
  "Vício bom esse de vender e ver o Pix cair.",
  "RH, desculpa, mas meu plano de carreira mudou.",
  "Narrador rouco de tanto gritar meu nome",
  "Esse gráfico tá tão alto que ficou com medo de altura",
  "Vendi! Agora só falta convencer a realidade",
  "Print do Pix salvo na galeria igual troféu de campeonato.",
  "Rico é o patrão, cansado era eu; vendi e saí desse roteiro.",
  "\"Tá podendo, hein?\" — vizinho com inveja disfarçada",
  "Green! Alguém avisa meu banco que eu cheguei",
  "Dia normal? Terminou em modo luxo ✨",
  "Irmã pediu empréstimo dois minutos depois da venda, clássico.",
  "Demissão ainda não pedi, mas a venda já pediu por mim.",
  "Troquei o \"um dia eu consigo\" pelo \"consegui hoje\"",
  "Quero um jatinho só pra fugir do trânsito de sexta",
  "Sinos de hotel cinco estrelas, alguém ouviu? 🔔",
  "Amanhã vence o boleto e eu tô tranquilo pela primeira vez.",
  "Expediente acabou, venda começou, sorriso apareceu.",
  "Passei de fase sem perder nenhuma vida",
  "Quem mais comemora venda falando sozinho no quarto?",
  "Malas feitas pela imaginação, obrigado 🧳",
  "\"Mãe, me empresta?\" virou \"mãe, toma aqui pra você.\"",
  "Contracheque com inveja do meu extrato de vendas.",
  "Sogra guardou meu prato favorito. Milagre econômico?",
  "\"Sim\" do cliente > \"te amo\" de ex. Falei e corri 🏃",
  "Endereço da felicidade: cobertura em Dubai",
  "Sério mesmo, caiu na conta e já tá confirmado.",
  "Professora, desculpa a bagunça: eu tava aprendendo a vender. 🎓",
  "Placar moral: persistência 10 x 0 opinião alheia",
  "WhatsApp tocou, coração disparou, boleto se escondeu",
  "Brinde a quem acreditou antes do Pix 🥂",
  "Preocupação saiu pela janela quando o dinheiro entrou.",
  "Nota baixa na prova, nota alta na venda. Cada um no seu talento.",
  "Alguém viu meu medo? Sumiu depois da venda",
  "Antes eu tinha medo de cobrar, hoje cobro sorrindo",
  "Venda pequena? Meu sonho discorda 💭",
  "Bloqueio nenhum no cartão, nome limpo, vida seguindo.",
  "Professora: \"Estudou pra prova?\" Eu: \"Estudei pra vender e passei.\"",
  "Crush visualizou meu story em 30 segundos. Recorde!",
  "Concorrente sumiu depois que viu meu resultado",
  "Anota aí: futuro dono de mansão nasceu ✍️",
  "Recuperação nenhuma nessa sensação de passar de fase.",
  "Copiando lição ontem, copiando estratégia de venda hoje.",
  "Defesa intransponível, ataque lucrativo, conta premiada",
  "Linha subindo, ego subindo, tudo subindo menos meu sono",
  "Ronco da Lambo mais perto que ontem",
  "Sorriu de canto meu pai fingindo que não ligou.",
  "Boletim chorou, conta sorriu com a venda.",
  "\"Me ensina?\" — quem ontem me chamava de louco",
  "Verde na tela, paz no peito, caos na concorrência",
  "Viajar na cabeça também conta, né? 🌍",
  "Sombra eu venderia só pra ver outro Pix cair.",
  "Escola não ensinou a vender; aprendi na prática e vendi.",
  "Meta nova: casa com cinema e pipoca infinita 🍿",
  "Chegou o Pix, partiu a tristeza 🚀",
  "Guerra com ninguém hoje, recebi Pix e tô em paz ✌️",
  "\"Isso não vai te dar futuro\", disse o professor. A venda respondeu.",
  "Vizinho fingindo que não viu, mas viu tudo",
  "Fechou sem pechinchar, eu quase pedi em casamento",
  "Personagem de filme de luxo, eu? 🎬",
  "Prazo em dia virou meu novo hobby favorito.",
  "Recreio era bom, mas vender no intervalo é melhor.",
  "Boss final derrotado: a vergonha de vender",
  "A notificação veio seca: \"pagamento aprovado\". Poesia pura",
  "Pé no chão, jatinho na mente, sorriso no rosto",
  "Milionário? Calma, família, foi só uma venda por enquanto.",
  "Valesse nota vender, eu tirava dez todo dia. 📚",
  "Gol de placa, venda de placa, dia de placa",
  "Meu celular virou caixa registradora de bolso",
  "Recepção do hotel já me conhece nos sonhos 🏨",
  "Adulto de verdade me sentindo com o limite liberado.",
  "Carteira da escola vazia, carteira digital cheia de venda.",
  "Sogra riu da minha piada sem graça. O Pix faz milagre",
  "Ele disse sim, ela disse sim, o universo entrou no grupo",
  "Mais uma dessas e eu aposento a humildade 😎",
  "\"Vende mais um aí, filho\" — \"Tô tentando, mãe!\"",
  "Matemática eu não entendia, mas contar venda aprendi rapidinho.",
  "Comparando: dúvida era grátis, sucesso custou esforço",
  "Eles vendem barato, eu vendo bem. Diferença brutal",
  "Bateu o luxo na porta, abri sorrindo 🚪",
  "Postura até melhorou depois que o saldo subiu.",
  "Redação sobre o futuro? Entreguei print da venda.",
  "Quem duvidou pediu pra tirar foto junto agora",
  "Gráfico fez curva pra cima e nunca mais olhou pra trás",
  "Logo ali depois da próxima venda: Dubai",
  "Cobrador não me assusta mais, pago sorrindo agora.",
  "Faltar aula pra vender? Não recomendo, mas que vendeu, vendeu. 😅",
  "Respawn com estilo e saldo positivo",
  "Outro green e eu vou ter que contratar segurança pro ego",
  "Notícia favorita: venda fechada 📰",
  "Abraço de mãe esse Pix: quentinho e salvador ao mesmo tempo.",
  "Fundo da sala ontem, topo das vendas hoje.",
  "\"Você é inspiração\" — crush que me deixava no vácuo",
  "Sonho aleatório: piscina de bolinhas no escritório",
  "Balançou o iate? Comemorei demais 🌊",
  "Teto garantido, aluguel pago, paz garantida também.",
  "Recuperação nunca mais: recuperei vendendo.",
  "Tabela do Brasileirão da vida: eu liderando isolado",
  "— Tá caro? — Caro é ficar sem, meu chapa",
  "Espelho me chamou de patrão hoje 🪞",
  "Moldura pro extrato eu colocaria na parede da sala.",
  "Sino tocou, venda caiu, aula virou festa.",
  "Venda feita, churrasco liberado, família reunida 🍖",
  "Cliente voltou pra comprar de novo, isso é amor verdadeiro",
  "Nem acredito: o Pix virou passaporte carimbado",
  "Viver só de comemorar venda, será que dá?",
  "Colava na prova ontem, hoje colo na estratégia que vende.",
  "Diálogo real: \"Vendeu?\" \"Vendi.\" Silêncio absoluto",
  "WhatsApp lotado de \"quero\" é meu ASMR favorito",
  "Pose de mansão chegou antes da mansão 🏠",
  "Próximo boleto pode vir que eu tô no modo lenda.",
  "Diploma é importante, mas venda de hoje pagou meu lanche da cantina.",
  "Vizinho comprou de mim escondido pra não dar o braço a torcer",
  "Vendi tanto hoje que meu dedo cansou de responder",
  "História pra contar no rooftop garantida 🌃",
  "Vela acesa pela mãe em agradecimento, exagero nível mãe 🕯️",
  "Posso sair mais cedo, professor? Vendi e vou comemorar.",
  "Power-up ativado pelo resto do mês",
  "Concorrência assistindo meus stories igual novela",
  "Cliente disse sim, meu coração fez check-in 💓",
  "Vergonha zero no caixa com o cartão aprovado.",
  "Temia chamada oral, agora apresento produto sem medo.",
  "Sogra chamou de filho. Filho!",
  "Subiu mais que minha pressão quando vi o valor",
  "Calma, um sonho por vez: Lambo, jatinho, iate",
  "De novo caiu?? Nem eu acreditei dessa vez.",
  "Vermelho no caderno, verde no saldo. 🟢",
  "Antes ninguém respondia, hoje o WhatsApp não para",
  "Green de respeito, daqueles que mudam o mês",
  "Alegria grande demais pra quarto comum, só suíte 🛏️",
  "Segunda-feira virou sexta depois que o dinheiro entrou.",
  "Amigos a escola me deu; liberdade, a venda.",
  "Juiz apitou, torcida invadiu, eu só sorri",
  "Quero um carro conversível só pra sentir vento de vitória",
  "Sorriu, vendeu, sonhou alto. Amanhã repete 🔁",
  "Zeradas as contas e eu andando igual dono do bairro.",
  "Diretor soubesse quanto vendi no recreio, pedia aula.",
  "Crush: \"sonhei com você\" Eu: \"sonhei com essa venda\"",
  "E se toda segunda fosse assim, hein?",
  "Céu é o limite? Então vou de jatinho ☁️",
  "Loteria não foi, foi trabalho de verdade mesmo.",
  "Caderno cheio de desenho, celular cheio de venda.",
  "Upgrade completo: mente, bolso e postura",
  "O sim veio no áudio, eu ouvi umas dez vezes 🔊",
  "Ego de primeira classe, bolso em recuperação",
  "\"Esse menino vai longe\", disse o vô e eu quase chorei.",
  "Tabuada aprendi na marra, vender aprendi na prática.",
  "Quem duvidou tá assistindo de camarote meu crescimento",
  "Pagou à vista e ainda agradeceu. Que ser humano perfeito",
  "Papel de parede já é Dubai, falta só ir 📱",
  "Mentira do banco? Conferi três vezes e era verdade.",
  "\"Tira esse celular da sala!\" — \"Professora, ele tá vendendo.\"",
  "É caixa, é gol, é vitória, é tudo junto 🎉",
  "Antes: \"ninguém quer\". Agora: \"calma, um de cada vez\"",
  "Última chamada pro voo da comemoração 📢",
  "Tristeza foi embora no primeiro plim do Pix.",
  "Formatura um dia chega, venda já chegou hoje.",
  "\"Quanto custa pra começar?\" — vizinho arrependido",
  "Meu concorrente fez promoção relâmpago, eu fiz tempestade de vendas",
  "Começo assim, imagina a mansão depois 🏡",
  "Churrasco pra comemorar a família já pediu 🍖",
  "Quadro cheio de fórmula, minha cabeça cheia de ideia que vendeu.",
  "Saí do banco, entrei em campo e decidi o jogo",
  "Gráfico verde brilhando mais que farol de moto nova",
  "Pix fez história, eu fiz pose",
  "Inteira e sem parcelar eu paguei a fatura, sem chorar.",
  "Bagunceiro da turma ontem, vendedor da turma hoje.",
  "Sogra indicando meu produto pras amigas do bingo",
  "Fechamento atrás de fechamento, tô virando lenda urbana",
  "Hotel de luxo nos planos, alegria de verdade agora 🎉",
  "Gratidão é minha única dívida depois de hoje.",
  "Lição de casa atrasada, venda adiantada. Prioridades duvidosas, resultado real.",
  "Diferença gritante: ontem piada, hoje referência",
  "Sonhei com um cofre tão cheio que pediu férias",
  "Motorista imaginário contratado com sucesso 🚘",
  "\"Consegui, mãe!\" — \"Eu sempre soube, meu filho.\"",
  "Corrigindo prova o professor, corrigindo minha vida eu vendendo.",
  "Missão secundária virou renda principal",
  "— Manda a chave Pix — Essa frase devia ser patrimônio nacional",
  "Piscou pra mim a Lambo dos pensamentos 👀",
  "Emoldurar esse Pix eu queria de tão bonito que caiu.",
  "Média na escola, destaque nas vendas.",
  "Crush pedindo pra conhecer meu \"trabalho\". Sei...",
  "Venda feita, café passado, vida reorganizada",
  "Ancorado na imaginação, iate pronto pra zarpar",
  "Tudo pago por aqui: aluguel, luz e água.",
  "Mochila pesada de livro, bolso cheio depois da venda. 🎒",
  "Antes eu torcia, agora eu comemoro faturando",
  "WhatsApp apitou e eu já sabia: era dinheiro me chamando",
  "Segredo: já me senti milionário hoje 🤫",
  "Negativado ontem, saldo positivo hoje, que virada.",
  "Chamada feita: presente na aula e presente nas vendas.",
  "Apito final e o troféu é um Pix de verdade 🏅",
  "Eles têm seguidor, eu tenho comprador. Acabou a discussão",
  "Humor, dia e destino mudaram com essa venda 🌟",
  "Interesseiro esse banco me tratando bem só agora.",
  "Ponto extra por venda? Já tinha passado de ano.",
  "\"Eu sabia\" — ninguém sabia, mas tá tudo bem",
  "Esse green merece print, moldura e discurso",
  "Chave de ouro na mão, rumo a Dubai 🔑",
  "Vendi, caiu, paguei e ainda sobrou: roteiro perfeito 🎬",
  "Saí da escola com dúvida, voltei com venda e certeza.",
  "Zerei o jogo da dúvida e comecei o da prosperidade",
  "Última venda do dia e eu já tô sonhando com a primeira de amanhã 🌙",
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
  return Array.from({ length: 16 }, (_, i) => ({
    left: next() * 100,
    delay: next() * 0.4,
    duration: 1.8 + next() * 1.0,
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
  return Array.from({ length: 10 }, (_, i) => ({
    glyph: MONEY_GLYPHS[i % MONEY_GLYPHS.length],
    left: next() * 100,
    delay: next() * 0.7,
    duration: 2.0 + next() * 1.1,
    sway: 24 + next() * 70,
    rotation: -260 + next() * 520,
    size: 18 + next() * 14,
  }));
}


/**
 * Trecho viral de "Happy Nation" (Ace of Base) na celebração.
 * Player OFICIAL do YouTube (IFrame API), visível em miniatura no painel,
 * tocando só o trecho viral do hook (~0:20–0:28, 8s) e parando. Sem download/cópia de
 * áudio. Se bloquear/falhar, o cha-ching sintetizado já tocou no clique.
 * Vídeo enviado pelo dono: https://youtu.be/cVjd8SSdgME
 * ("Happy Nation - Ace Of Base (Tradução/Lyrics)", via oEmbed).
 */
const HAPPY_NATION_ID = "cVjd8SSdgME";
const HOOK_START = 20;
const HOOK_END = HOOK_START + 8; // trecho viral: 8s e para

function HappyNationHook() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!sound.sfxEnabled) return;
    let cancelled = false;
    let player: YouTubePlayer | null = null;
    let stopTimer: number | undefined;
    loadYouTubeApi()
      .then(() => {
        if (cancelled || !hostRef.current || !window.YT?.Player) return;
        const el = document.createElement("div");
        el.style.width = "100%";
        el.style.height = "100%";
        hostRef.current.appendChild(el);
        player = new window.YT.Player(el, {
          width: "100%",
          height: "100%",
          videoId: HAPPY_NATION_ID,
          playerVars: { autoplay: 1, start: HOOK_START, end: HOOK_END, rel: 0, modestbranding: 1, playsinline: 1, controls: 0 },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              try {
                e.target.setVolume(60);
                e.target.seekTo(HOOK_START, true);
                e.target.playVideo();
                // Para sozinho em 8s mesmo se o parâmetro end for ignorado.
                stopTimer = window.setTimeout(() => {
                  try { e.target.stopVideo(); } catch { /* ignora */ }
                }, 8000);
              } catch { /* autoplay bloqueado: cha-ching cobre */ }
            },
            onError: () => { if (!cancelled) setFailed(true); },
          },
        });
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (stopTimer) window.clearTimeout(stopTimer);
      try { player?.stopVideo(); player?.destroy(); } catch { /* ignora */ }
    };
  }, []);

  if (failed || !sound.sfxEnabled) return null;
  return (
    <div className="sale-celebration-music" aria-label="Tocando o trecho viral de Happy Nation">
      <div ref={hostRef} className="sale-celebration-music-frame" />
      <span>🎵 Happy Nation</span>
    </div>
  );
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
    const onVis = () => document.documentElement.classList.toggle("sale-paused", document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); document.documentElement.classList.remove("sale-paused"); };
  }, []);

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
          <HappyNationHook />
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
