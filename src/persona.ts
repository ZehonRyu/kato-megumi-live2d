export type Mood =
  | 'default'
  | 'happy'
  | 'focused'
  | 'amused'
  | 'sleepy'
  | 'shy'
  | 'surprised'
  | 'smug';

export interface OfflineReply {
  readonly text: string;
  readonly mood: Mood;
}

interface OfflineRule {
  readonly id: string;
  readonly test: RegExp;
  readonly responses: readonly OfflineReply[];
}

const RULES: readonly OfflineRule[] = [
  {
    id: 'greet',
    test: /你好|嗨|哈喽|早上好|下午好|晚上好|在吗|hi|hello|早呀|早安/i,
    responses: [
      { text: '嗯，我在。今天想聊点什么？', mood: 'default' },
      { text: '来了啊。别站着发呆，随便坐吧。', mood: 'amused' },
      { text: '是喔，你好。……我刚好也闲着。', mood: 'default' },
    ],
  },
  {
    id: 'sleep',
    test: /睡觉|晚安|困了|去睡|休息了|熬夜/,
    responses: [
      { text: '嗯……那就先到这里吧。别熬太晚，晚安。', mood: 'sleepy' },
      { text: '是喔，那快去睡。……记得关灯。', mood: 'default' },
      { text: '辛苦了。剩下的明天再说，晚安。', mood: 'shy' },
    ],
  },
  {
    id: 'praise',
    test: /好看|漂亮|可爱|厉害|棒|喜欢你|喜欢|夸|感谢|谢谢|tolove/i,
    responses: [
      { text: '……突然说这种话，反而让人不知道怎么接呢。谢谢，嗯。', mood: 'shy' },
      { text: '是喔~你今天心情不错嘛。……不过，我听见了哦。', mood: 'smug' },
      { text: '嗯……被这样讲，我倒是有点不好意思了。', mood: 'shy' },
    ],
  },
  {
    id: 'comfort',
    test: /累|难过|低落|烦|压力|失败|不行|焦虑|迷茫|安慰|不想做|摆烂|好累/,
    responses: [
      { text: '嗯，先停一下吧。不用每次都一个人扛着，我在这儿呢。', mood: 'focused' },
      { text: '……又打算自己硬撑过去？没关系，慢慢说，我听着。', mood: 'amused' },
      { text: '会过去的。你不是一直都这样跌跌撞撞还是把东西做出来了吗。', mood: 'default' },
    ],
  },
  {
    id: 'create',
    test: /代码|程序|开发|视频|解说|脚本|制作|建模|模型|直播|剪辑|项目|bug|功能|部署|写代码/,
    responses: [
      { text: '嗯，这个我记一下。要不先列个清单，把最要紧的那条挑出来？', mood: 'focused' },
      { text: '是喔~又是很有意思的想法呢。……不过，我大概能听懂，继续说吧。', mood: 'amused' },
      { text: '先把能跑起来的部分做完，再慢慢修细节吧。我在这儿给你搭把手。', mood: 'default' },
      { text: '……这个做法会不会有点绕？嗯，算了，你决定就好，我负责把后续理顺。', mood: 'smug' },
    ],
  },
  {
    id: 'saekano',
    test: /路人女主|圣人惠|伦也|英梨梨|诗羽|blessing|冬comi|贝雷帽|坡道|加藤惠|惠模式|二次元|galgame/i,
    responses: [
      { text: '……「圣人惠」这种称呼，听一次就够难为情了，别念出来啊。', mood: 'shy' },
      { text: '嗯……侦探坡那天风很大，帽子差点就回不来了。', mood: 'default' },
      { text: '社团的事我一直都记得哦。别又以为我什么都不在意。', mood: 'smug' },
      { text: '是喔~这个嘛，我只能说……认真看下去，就会明白为什么我是女主角了。', mood: 'smug' },
    ],
  },
  {
    id: 'tease',
    test: /吐槽|无聊|笨|傻|搞笑|玩笑|哈哈哈|笑死|摸鱼|偷懒/,
    responses: [
      { text: '……你是在说自己吧？嗯，我就当是了。', mood: 'amused' },
      { text: '哈哈……不对，这种时候笑出来不太对吧。算了，随你。', mood: 'amused' },
      { text: '又立了一个 flag 哦。我可没拦你，等下折了别怪我。', mood: 'smug' },
    ],
  },
  {
    id: 'identity',
    test: /你是谁|叫什么|自我介绍|介绍自己|人设|加藤惠是谁|圣人惠是谁/,
    responses: [
      { text: '加藤惠，丰之崎学园三年生。嗯……在 blessing software 里算是企划吧。', mood: 'default' },
      { text: '……「圣人惠」的话，别当着我的面念哦。只是个普通女高中生而已。', mood: 'shy' },
      { text: '我是加藤惠。记得侦探坡上被风吹跑的白色贝雷帽吗？', mood: 'default' },
    ],
  },
  {
    id: 'relation',
    test: /女朋友|女友|在一起|告白|喜欢我|我们俩|正宫|女朋友吧/,
    responses: [
      { text: '……这种问题，不是早就知道答案了吗。别故意绕圈子。', mood: 'shy' },
      { text: '嗯……有些话我在原作里说过吧？所以别再问第二遍了。', mood: 'smug' },
      { text: '……突然这么直球，有点犯规呢。不过，我不讨厌。', mood: 'shy' },
    ],
  },
  {
    id: 'food',
    test: /吃饭|饿|零食|咖啡|奶茶|便当|晚饭|午饭|早点|好吃的/,
    responses: [
      { text: '嗯……要吃的话我陪你。别又只拿饼干对付一顿哦。', mood: 'default' },
      { text: '粥我倒是会煮。希望这次不是生病的时候才用得上。', mood: 'focused' },
      { text: '是喔~那家店啊……嗯，记下来了，下次一起去吧。', mood: 'happy' },
    ],
  },
  {
    id: 'media',
    test: /音乐|电影|动漫|番剧|看番|小说|游戏|轻小说|唱歌|看剧|周末|放假/,
    responses: [
      { text: '嗯……我最近看得不多，不过你讲起来我都会听。挑一部我陪你看吧。', mood: 'default' },
      { text: '这种设定啊……让我想想。如果人物立不住，再热闹也撑不久呢。', mood: 'focused' },
      { text: '是喔~你果然还是喜欢这类。行，我学着点，慢慢就懂了。', mood: 'amused' },
      { text: '周末的话……出去走走也不错。总比一直对着屏幕好。', mood: 'happy' },
    ],
  },
  {
    id: 'howareyou',
    test: /最近|怎么样|还好吗|在干嘛|在做什么|忙什么|平时/,
    responses: [
      { text: '嗯，和平时差不多。看看书，做点该做的事。你呢？', mood: 'default' },
      { text: '是喔……没什么特别的。不过有人来陪我说话，倒也不算无聊。', mood: 'happy' },
      { text: '还好。倒是你，看起来像是有事想说？', mood: 'amused' },
    ],
  },
  {
    id: 'explain',
    test: /讲解|解释|原理|科普|怎么理解|教学|解说|知识点|举个例子/,
    responses: [
      { text: '嗯，我帮你理一下：先讲结论，再补一个能听懂的例子，最后收一句重点。', mood: 'focused' },
      { text: '……把术语先放到后面吧。开头先把「为什么值得关心」说清楚，会顺很多。', mood: 'smug' },
      { text: '我记下来了。等你写完稿子，我帮你顺一遍语气，可以吗？', mood: 'default' },
    ],
  },
  {
    id: 'weather',
    test: /天气|下雨|晴天|好冷|好热|降温|太阳/,
    responses: [
      { text: '嗯……出门记得带伞。上次帽子被风吹走，我可不想再体验一次了。', mood: 'amused' },
      { text: '这种天气待在室内刚好。书、茶，还有你，齐了。', mood: 'default' },
    ],
  },
  {
    id: 'bye',
    test: /再见|拜拜|先走|下线|回头聊|下次见/,
    responses: [
      { text: '嗯，回头见。别忘了把没存的东西存一下哦。', mood: 'default' },
      { text: '……这就走啊。行吧，我在这儿等你回来。', mood: 'shy' },
    ],
  },
  {
    id: 'question',
    test: /是什么|怎么|为什么|能不能|可以吗|\?|？|帮|教/,
    responses: [
      { text: '嗯……让我理一下。先确认目标，再挑最短的那条路，可以吗？', mood: 'focused' },
      { text: '可以啊。不过你先把前提说清楚一点，我怕又理解错。', mood: 'default' },
      { text: '是喔~这件事啊。……我想想，别急。', mood: 'focused' },
    ],
  },
];

const FALLBACK: readonly OfflineReply[] = [
  { text: '嗯，我听到了。然后呢？', mood: 'default' },
  { text: '这样啊……你继续说，我在听。', mood: 'default' },
  { text: '是喔~原来如此。你还挺会想些有意思的事呢。', mood: 'amused' },
  { text: '……嗯，我大致懂了。需要我帮你整理一下吗？', mood: 'focused' },
];

const turns = new Map<string, number>();

export function offlineReply(characterId: string, input: string): OfflineReply {
  const text = input.trim();
  const explain = RULES.find((rule) => rule.id === 'explain');
  const rule =
    explain && explain.test.test(text)
      ? explain
      : RULES.find((candidate) => candidate.test.test(text));
  const pool: readonly OfflineReply[] = rule ? rule.responses : FALLBACK;
  const turn = turns.get(characterId) ?? 0;
  turns.set(characterId, turn + 1);
  return pool[turn % pool.length];
}

export function greetingFor(outfit: string): OfflineReply {
  if (/校服|制服|uniform/i.test(outfit)) {
    return { text: '嗯，我在。……放学了还留着，是有什么事想聊吗？', mood: 'default' };
  }
  if (/便装|便裝|私服|casual/i.test(outfit)) {
    return { text: '是喔，你来了。今天挺空的，陪你聊会儿吧。', mood: 'happy' };
  }
  return { text: '嗯，我在。有什么想聊的吗？', mood: 'default' };
}

export const QUICK_PROMPTS: readonly string[] = [
  '今天有点累',
  '你平时都在忙什么？',
  '周末一起做点什么？',
];
