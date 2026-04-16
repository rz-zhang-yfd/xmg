        let _bqInitialized = false;

        (function() {
            const _origShowView = window.showView;
            window.showView = function(viewId) {
                if (_origShowView) _origShowView(viewId);
                const bqBottomBar = document.getElementById('bq-bottom-bar');
                if (bqBottomBar) bqBottomBar.style.display = viewId === 'view-bq-progress' ? 'flex' : 'none';
                if (viewId === 'view-biaoqing' && !_bqInitialized && typeof window.bqInit === 'function') {
                    window.bqInit();
                    _bqInitialized = true;
                }
            };
        })();

        async function bqReserveTaskNumber() {
            if (typeof reserveNextTaskNumber === 'function') {
                return reserveNextTaskNumber();
            }
            currentTaskNumber++;
            return currentTaskNumber;
        }

        // ===== 表情动态模块 (bq = biaoqing) =====
        // ==========================================================================

        // ─── 表情数据 ─────────────────────────────────────────────────────
        const BQ_EMOTIONS = [
{id:'zan1',label:'赞1',emoji:'👍',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头左侧倾斜（明确强调），右肩略低。人物抬起左手，在脸颊旁竖起大拇指，手臂自然弯曲，右臂自然下垂，脸颊旁点缀着黄色星芒特效。表情：双眼圆睁看向镜头，眉毛微微上扬，嘴巴大张露出牙齿，嘴角大幅上扬，笑容爽朗又充满活力，传递出热情夸赞、极度认可的情绪，纰白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/zan1.jpg',category:'happy'},
{id:'zan2',label:'赞2',emoji:'👍',builtInPrompt:'角色身体和面部均呈现明确的四分之三侧向视角（面向镜头左侧）（明确强调）。在这个明确的侧身姿态下，人物将他的左臂高高举起，手臂伸直，左手竖起大拇指，指尖旁有黄色星芒特效。右臂自然下垂。由于身体侧向，能清晰展示整个左臂高举的动态，而不是完全正面对着镜头。表情：双眼睁大，眼神看向镜头左上方，眼尾微微下垂，脸颊两侧有波浪状泪痕带，嘴角带着浅浅微笑，眉毛微微皱起，呈现出感动、欣慰又激动的神态，像是含泪点赞，饱含复杂又真挚的认可情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/zan2.jpg',category:'happy'},
{id:'zan3',label:'赞3',emoji:'👍',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头左侧倾斜（明确强调），人物抬起左手，在胸前竖起大拇指，手臂弯曲，指尖旁点缀着黄色星芒特效，右臂自然下垂。表情：双眼睁大，眉毛微微皱起，嘴角带着自信又坚定的微笑，眼神看向镜头，神态沉稳有力，传递出笃定的赞赏与肯定，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/zan3.jpg',category:'happy'},
{id:'zan4',label:'赞4',emoji:'👍',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头右侧倾斜（明确强调），随着右手高举而倾斜，左肩略高。人物将右臂高高举起，头部微微倾斜，手臂伸直，右手竖起大拇指，指尖旁有黄色星芒特效，左臂自然下垂。表情：双眼圆睁，眼神看向镜头，眉毛微微上扬，嘴巴大张露出牙齿，笑容灿烂又欢快，传递出雀跃、兴奋的夸赞情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/zan4.jpg',category:'happy'},
{id:'zan5',label:'赞5',emoji:'👍',builtInPrompt:'角色身体和面部均呈现明确的四分之三侧向视角（面向镜头右侧）（明确强调）。微微耸肩，人物抬起双手，在胸前交替竖起大拇指，做出连续点赞的动作，旁边配有大大的"赞！"的文字。表情：双眼圆睁，眼神看向镜头，眉毛微微上扬，嘴巴大张露出整齐牙齿，笑容爽朗又充满热情，传递出强烈的认可与夸赞情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/zan5.jpg',category:'happy'},
{id:'xingfen1',label:'兴奋1',emoji:'🤩',builtInPrompt:'角色面部完全正对镜头。身体向镜头前倾（明确强调），人物抬起双手，双手捧住脸颊，指尖微微弯曲，脸颊旁和头顶点缀着黄色星芒特效。表情：双眼睁大，眼神看向镜头，眼中带着星芒状高光，眉毛微微上扬，嘴巴呈O型张开，呈现出惊喜、激动的神态，传递出强烈的兴奋感，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xingfen1.jpg',category:'happy'},
{id:'xingfen2',label:'兴奋2',emoji:'😆',builtInPrompt:'角色面部朝镜头右侧，身体朝镜头左侧（明确强调）。人物抬起双手，双手食指扣紧放在脸颊右侧，手轻轻触碰脸颊，头顶和脸颊旁有红色小花与黄色星芒特效。表情：双眼睁大眼神朝向镜头，眉毛微微上扬，嘴角咧开露出牙齿，笑容甜美又雀跃，传递出害羞又开心的兴奋情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xingfen2.jpg',category:'happy'},
{id:'xingfen3',label:'兴奋3',emoji:'🙏',builtInPrompt:'角色面部完全正对镜头。人物抬起双手，双手在胸前合十，手指紧紧并拢交叉扣紧，头顶和脸颊旁有红色小花与黄色星芒特效。表情：双眼睁大看向镜头，眼中带着星芒高光，眉毛微微上扬，嘴巴大张露出牙齿，笑容灿烂又充满期待，传递出满怀欣喜的兴奋感，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xingfen3.jpg',category:'happy'},
{id:'xingfen4',label:'兴奋4',emoji:'🎉',builtInPrompt:'全身完整展示（明确强调，必须展示完整的头部、身体、双腿和双脚，不可裁切任何身体部位）。角色面部身体微微面向镜头左侧（明确强调），微微抬头（明确强调）。人物双臂交替高高举起，双手握拳，一腿弯曲呈跳跃姿态，身体微微前倾，周围有音符特效。表情：双眼圆睁看向镜头，眉毛高高上扬，嘴巴大张露出牙齿，笑容极具感染力，传递出欢呼雀跃、极度兴奋的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xingfen4.jpg',category:'happy'},
{id:'xingfen5',label:'兴奋5',emoji:'🥳',builtInPrompt:'角色面部完全正对镜头，身体向镜头前倾（明确强调）。人物双臂向两侧大大张开，手掌摊开，身体微微后仰，周围有红色小花与黄色星芒特效。表情：双眼圆睁看向镜头，眉毛高高上扬，嘴巴大张露出牙齿，笑容爽朗又奔放，传递出尽情释放、无比畅快的兴奋感，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xingfen5.jpg',category:'happy'},
{id:'weixiao1',label:'微笑1',emoji:'😌',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头右侧倾斜（明确强调）。人物双手自然放在身体腹部，姿态放松、舒适。表情：双眼眯起成弯月状，眉毛弯弯，嘴角带着温和的浅笑，神态平和又温柔，传递出恬静的愉悦感，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/weixiao1.jpg',category:'happy'},
{id:'weixiao2',label:'微笑2',emoji:'🙂',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头左侧倾斜（明确强调），肩膀高度自然。人物双臂自然垂在身体两侧，姿态端正又放松。表情：双眼睁大看向镜头，眼神明亮，眉毛弯弯，嘴角带着浅浅的微笑，神态乖巧又温和，传递出干净的愉悦感，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/weixiao2.jpg',category:'happy'},
{id:'confused1',label:'困惑1',emoji:'😕',builtInPrompt:'角色面部和身体略微偏向镜头左侧（明确强调），并非完全正对镜头。人物抬起右手，放在头顶处，手指轻轻抓挠着头发，左臂自然下垂。表情：双眼睁大看向镜头左上方，眼神带着迷茫，眉毛微微蹙起，嘴角向下撇，头顶和脸颊旁有黄色问号符号，整体呈现出困惑、不解的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/confused1.jpg',category:'idea'},
{id:'confused2',label:'困惑2',emoji:'🤨',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头右侧倾斜（明确强调），舒适地支撑全身重量。人物抬起右手，手掌托住下巴，手指自然收拢，左臂弯曲放在身前。表情：双眼睁大，眼神专注看向镜头上方，眉毛微微皱起，嘴角抿成平直的线条，头顶有三个黄色问号符号，整体是认真思考、陷入沉思的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/confused2.jpg',category:'idea'},
{id:'confused3',label:'困惑3',emoji:'😟',builtInPrompt:'角色面部略微偏向镜头左侧（明确强调），并非完全正对镜头。人物抬起左手，放在左侧太阳穴附近，手指轻轻触碰头部，右臂自然下垂。表情：双眼睁大看向镜头上方，眼神带着疑惑，眉毛微微蹙起，嘴角抿成平直的线条，脸颊旁有黄色问号符号，整体呈现出疑惑、努力回想的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/confused3.jpg',category:'idea'},
{id:'confused4',label:'困惑4',emoji:'🫤',builtInPrompt:'角色面部和身体略微偏向镜头右侧（明确强调），并非完全正对镜头。人物抬起右手，食指轻轻触碰右侧脸颊，其余手指自然弯曲，左臂自然下垂。表情：双眼睁大看向镜头右上方，眼神带着迟疑，眉毛微微蹙起，嘴角向下撇，头顶有黄色问号符号，整体是犹豫、拿不定主意的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/confused4.jpg',category:'idea'},
{id:'confused5',label:'困惑5',emoji:'🧐',builtInPrompt:'角色面部和身体略微偏向镜头左侧（明确强调），并非完全正对镜头。人物抬起右手，右手大拇指和食指伸开放在嘴下，其余手指自然收拢，左手交叉放在右臂下方。表情：双眼睁大看向镜头左上方，眼神带着困惑，眉毛微微蹙起，嘴角向下撇，头顶有两个黄色问号符号，整体是疑惑、若有所思的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/confused5.jpg',category:'idea'},
{id:'lingguang1',label:'灵光一闪1',emoji:'💡',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头左侧倾斜（明确强调），上半身前倾。人物头顶有亮起的灯泡特效，左右手放在胸前，右手轻轻攥起拳头用小拇指外侧的拳面向下锤向左手向上的掌心。表情：双眼睁大看向镜头，眉毛微微上扬，嘴巴呈O型张开，呈现出突然想到点子、恍然大悟的神态，传递出灵感乍现的惊喜感，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/lingguang1.jpg',category:'idea'},
{id:'lingguang2',label:'灵光一闪2',emoji:'💡',builtInPrompt:'角色面部身体微微朝向镜头左侧（明确强调）。人物头顶有亮起的灯泡特效，抬起双手，双手放在头部两侧，双手食指轻轻指向太阳穴。表情：双眼睁大看向镜头左上角，眉毛微微上扬，嘴巴大张露出牙齿，笑容明快，传递出灵感涌现、思路清晰的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/lingguang2.jpg',category:'idea'},
{id:'lingguang3',label:'灵光一闪3',emoji:'☝️',builtInPrompt:'角色面部身体微微朝向镜头左侧（明确强调），身体向上挺立。人物头顶有亮起的灯泡特效，抬起右手，食指向上指起，其余手指自然弯曲，左臂自然下垂。表情：双眼睁大看向镜头左上角，眉毛微微上扬，嘴巴大张露出牙齿，眼神坚定，传递出想到关键点子、胸有成竹的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/lingguang3.jpg',category:'idea'},
{id:'lingguang4',label:'灵光一闪4',emoji:'🤓',builtInPrompt:'角色面部身体微微朝向镜头左侧（明确强调）。人物头顶有亮起的灯泡特效，抬起右手，手掌摊开在眼前，大拇指和食指呈c状握着眼镜片，同时左手在身体前拿着书本，脸颊旁有黄色星芒特效。表情：眼镜被镜片遮挡，镜片中带着闪电高光，眉毛微微上扬，嘴巴呈O型张开，呈现出结合知识获得灵感的恍然大悟神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/lingguang4.jpg',category:'idea'},
{id:'bixin1',label:'比心1',emoji:'💕',builtInPrompt:'角色面部身体微微朝向镜头左侧（明确强调），并非完全正对镜头。人物抬头看向镜头左上方，人物抬起右手，手臂向上举起，食指大拇指交叉呈比心手势，周围有红色爱心与黄色星芒特效。表情：双眼睁大看向镜头左上方，眼尾微微上扬，嘴角带着温柔的笑意，眉毛微微弯起，传递出俏皮又温柔的喜爱情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/bixin1.jpg',category:'love'},
{id:'bixin2',label:'比心2',emoji:'💕',builtInPrompt:'角色面部微微朝向镜头左侧（明确强调）身体微微向镜头左侧倾斜。人物双臂向两侧大大张开，手掌摊开，身体微微前倾。表情：双眼睁大看向镜头，身体后方有一个大大的红色爱心，眉毛微微上扬，嘴巴大张露出牙齿，笑容热情又开朗，传递出毫无保留的喜爱与欢迎情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/bixin2.jpg',category:'love'},
{id:'bixin3',label:'比心3',emoji:'💕',builtInPrompt:'角色面部微微朝向镜头左侧（明确强调），身体微微朝向镜头右侧（明确强调），身体明确向左倾斜。人物抬起双手，在胸前比出心形手势，双手的大拇指和食指手指相互贴合，其余手指微微张开，同时右眼微微眯起。表情：左眼睁大，眉毛微微弯起，嘴角带着狡黠又温柔的微笑，传递出俏皮又充满爱意的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/bixin3.jpg',category:'love'},
{id:'bixin4',label:'比心4',emoji:'💕',builtInPrompt:'角色面部身体微微朝向镜头右侧（明确强调）。人物抬起双手，放在头顶两侧，呈比心状态，头顶和脸颊旁有红色爱心与黄色星芒特效。表情：双眼睁大看向镜头，眼尾微微上扬，嘴角带着温柔的笑意，眉毛微微弯起，传递出满心欢喜、充满爱意的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/bixin4.jpg',category:'love'},
{id:'bixin5',label:'比心5',emoji:'💕',builtInPrompt:'角色面部身体朝向镜头，并微微向右倾斜身体（明确强调）。人物双臂高高举起，双手共同托举着一个大爱心，将其举过头顶。表情：双眼睁大看向镜头，眼尾微微上扬，嘴角带着灿烂的笑容，眉毛微微弯起，传递出浓烈又直白的喜爱与祝福情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/bixin5.jpg',category:'love'},
{id:'haixiu1',label:'害羞1',emoji:'😳',builtInPrompt:'角色面部略微偏向镜头左侧，并非完全正对镜头。并微微向左倾斜身体（明确强调）。人物抬起俩手放在胸口前，两根食指轻触，其他手指自然弯曲攥紧。表情：右眼眯起，左眼睁大，眼中带着水光，看向镜头，嘴角咧开露出牙齿，眉毛微微弯起，传递出腼腆又开心的害羞神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/haixiu.jpg',category:'love'},
{id:'haixiu2',label:'害羞2',emoji:'😊',builtInPrompt:'角色面部略微偏向镜头右侧，并非完全正对镜头。人物抬起左手，轻轻触碰右侧后脑勺，右臂自然下垂。表情：双眼睁大看向镜头，眼中带着水光，嘴角带着浅浅的微笑，眉毛微微弯起，传递出温柔又腼腆的害羞情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/haixiu2.jpg',category:'love'},
{id:'huachi',label:'花痴星星眼',emoji:'🤩',builtInPrompt:'角色面部完全正对镜头。身体微微向镜头左侧倾斜（明确强调）。人物抬起双手，捂住嘴巴，手指紧紧并拢，身体微微向后仰、头向后倾，脚跟尚不稳。脸颊旁有黄色星芒特效。表情：双眼睁大看向镜头，眼中带着星芒高光，眉毛微微上扬，嘴巴被手遮挡但能看出上扬的弧度，传递出痴迷、心动的花痴神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/huachi.jpg',category:'love'},
{id:'qianda1',label:'欠打1',emoji:'😤',builtInPrompt:'角色面部完全正对镜头。并微微向右倾斜身体（明确强调）。人物抬起右手攥紧成拳抵在脸颊旁，手上有展示力量的效果线，左臂自然下垂。表情：双眼瞪大，眼中有火焰状高光，眉毛紧紧皱起，嘴角向下撇，呈现出又气又恼、带着挑衅的欠揍神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/qianda1.jpg',category:'mood'},
{id:'shengqi1',label:'生气1',emoji:'😡',builtInPrompt:'角色面部完全正对镜头。身体微微凹陷、上半身前倾（明确强调）。人物双臂交叉抱在胸前，姿态紧绷、预备爆发。表情：双眼皱眉瞪向镜头，鼻子眼睛处皆泛红，眉毛紧紧皱起，嘴角向下撇，传递出怒火中烧、气到涨红的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/shengqi1.jpg',category:'mood'},
{id:'shengqi2',label:'生气2',emoji:'😡',builtInPrompt:'角色面部完全正对镜头，身体偏向镜头右侧（明确强调）。人物双臂交叉抱在胸前，姿态紧绷，头顶有十字青筋特效。表情：双眼眯起看向镜头左侧，眼神锐利，眉毛紧紧皱成倒八字，嘴角向下撇，传递出隐忍又愤怒的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/shengqi2.jpg',category:'mood'},
{id:'shengqi3',label:'生气3',emoji:'🔥',builtInPrompt:'角色面部完全正对镜头。身体两侧推肩（明确强调）。人物双臂交叉抱在胸前，姿态紧绷、侧身挺立，身体后方周围有火焰特效，头顶有汗珠与碎角特效。表情：双眼皱眉瞪向镜头，眉毛紧紧皱起，嘴角紧抿露出牙齿，传递出怒火中烧、一发不可收拾的暴怒神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/shengqi3.jpg',category:'mood'},
{id:'shengqi4',label:'生气4',emoji:'💢',builtInPrompt:'角色面部身体偏向镜头左侧（明确强调）。人物双臂交叉抱在胸前，姿态紧绷，头顶有两个烟雾状特效。表情：双眼皱眉看向镜头上方，眼神冰冷，眉毛紧紧皱成倒八字，嘴角紧抿，传递出气压极低、隐忍到极致的愤怒神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/shengqi4.jpg',category:'mood'},
{id:'daku',label:'大哭',emoji:'😭',builtInPrompt:'角色身体完全正对镜头，身体上半身做成一个弓起蜷缩的形状（明确强调），头并不是一直上仰，更像是哭得流泪但想要坚持的样子。人物双臂自然垂在身体两侧，可以微微耸肩或摇晃，姿态不稳。表情：双眼紧紧闭起，眉毛蹙起，嘴巴大张，脸颊两侧有波浪状抛物线状的长长泪痕，传递出撕心裂肺、极度悲伤的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/daku.jpg',category:'mood'},
{id:'kuqi1',label:'哭泣1',emoji:'😢',builtInPrompt:'角色面部身体略微偏向镜头左侧（明确强调），并非完全正对镜头，身体微微凹陷如低落状。人物抬起左手，拿着纸巾擦拭眼角的泪水，右臂自然下垂。表情：双眼闭起，眉毛微微蹙起，嘴角向下撇，眼角挂着泪珠，传递出默默流泪、隐忍的悲伤情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/kuqi1.jpg',category:'mood'},
{id:'kuqi2',label:'哭泣2',emoji:'😿',builtInPrompt:'角色面部身体略微偏向镜头左侧（明确强调）并微微向镜头左侧倾斜。人物双臂自然垂在身体两侧，姿态低落。表情：双眼睁大，眼中带着水光，脸颊两侧有波浪状泪痕，嘴角向下撇，传递出委屈又难过的哭泣神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/kuqi2.jpg',category:'mood'},
{id:'kuqi3',label:'哭泣3',emoji:'😥',builtInPrompt:'角色面部身体略微偏向镜头左侧（明确强调），并非完全正对镜头。人物抬起右手，手指轻轻触碰眼角，擦拭泪水，右臂自然下垂。表情：双眼睁大看向镜头，眼中带着水光，眼角挂着泪珠，嘴角向下撇，传递出隐忍又委屈的悲伤情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/kuqi3.jpg',category:'mood'},
{id:'kuqi4',label:'哭泣4',emoji:'😞',builtInPrompt:'角色面部身体偏向镜头左侧（明确强调），并非完全正对镜头。人物双臂抱在膝盖上，身体蜷缩，姿态低落，身体旁有情绪低落的特效线。表情：双眼微睁看向地面，眼中带着水光，脸颊两侧有泪痕，嘴角向下撇，传递出无助又绝望的悲伤情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/kuqi4.jpg',category:'mood'},
{id:'wunai',label:'无奈摊手',emoji:'🤷',builtInPrompt:'角色面部身体微微朝向镜头左方（明确强调）。人物抬起双臂，向两侧摊开，手掌朝上，姿态舒展，耸肩（明确强调）。表情：双眼闭起，眉毛微微蹙起，嘴角抿成平直的线条，传递出无可奈何、无能为力的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/wunai.jpg',category:'mood'},
{id:'zhenjing',label:'震惊',emoji:'😱',builtInPrompt:'角色面部完全正对镜头。头身体向左倾斜（明确强调），人物抬起右手，手掌捂住嘴巴，左臂屈肘下垂，头顶有震惊特效。表情：双眼瞪大看向镜头，眉毛高高扬起，嘴巴被手遮挡但能看出大张的形态，传递出极度惊讶、不敢相信的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/zhenjing.jpg',category:'mood'},
{id:'tisheng',label:'提升喷雾',emoji:'💪',builtInPrompt:'角色面部身体朝向镜头左方（明确强调），整个人物需要有气势的体态、上半身向上卖力、身体有冲力状态。人物抬起双手，右胳膊直直上举，左胳膊屈肘，左手放胸前，双手各握着一瓶喷雾瓶，向身前喷洒，右手里的瓶身有"提升"字样，左手里的瓶身有"喷雾"字样，黑色字，黄色瓶身。表情：双眼睁大看向镜头，眉毛微微上扬，嘴巴大张露出牙齿，笑容兴奋又得意，传递出祈愿高分、志在必得的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/tisheng.jpg',category:'mood'},
{id:'jiayou',label:'加油',emoji:'📣',builtInPrompt:'角色面部微微朝向镜头左上方（明确强调），身体向右倾斜。人物双臂高高举起，双手各握着一个绒球花球，身体微微前倾，周围有碎纸特效。表情：双眼圆睁看向镜头左上方，眉毛高高上扬，嘴巴大张露出牙齿，笑容灿烂又充满活力，传递出热情助威、鼓舞人心的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/jiayou.jpg',category:'fun'},
{id:'kaiche',label:'开车',emoji:'🚗',builtInPrompt:'角色面部身体微微朝向镜头左方（明确强调）。人物坐在玩具车内，玩具车朝向镜头左下方，双手握住方向盘，做出驾驶的动作。表情：双眼弯弯看向镜头，眉毛微微上扬，嘴巴大张露出牙齿，笑容爽朗又兴奋，传递出玩耍时的开心与自在，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/kaiche.jpg',category:'fun'},
{id:'huaixiao',label:'坏笑',emoji:'😏',builtInPrompt:'角色身体朝向镜头左方（明确强调）面部微微朝向镜头左方（明确强调）。人物抬起左手，手掌捂住嘴巴，脸颊旁有抖动（笑时抖动的）特效线，右臂自然下垂。表情：双眼眯起看向镜头，嘴角咧开露出牙齿，眉毛微微弯起，传递出狡黠、恶作剧得逞的坏笑神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/huaixiao.jpg',category:'fun'},
{id:'qiaoheiban',label:'敲黑板',emoji:'📝',builtInPrompt:'全身完整展示（明确强调，必须展示完整的头部、身体、双腿和双脚，不可裁切任何身体部位）。角色面部身体微微朝向镜头左方（明确强调）。人物抬起右手，握着一根教鞭，手臂弯曲，左手背在身后。表情：双眼睁大看向镜头，眉毛微微上扬，嘴巴大张，眼神明亮，传递出强调重点、提醒注意的认真神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/qiaoheiban.jpg',category:'fun'},
{id:'liuliuliu1',label:'666 1',emoji:'🤙',builtInPrompt:'角色面部身体偏向镜头右侧（明确强调）。人物抬起右手，手掌靠近脸颊，做出挥手比6（大拇指和小拇指伸出，其他手指弯曲攥紧）的动作，旁边有"666"文字特效，左臂自然下垂。表情：双眼瞪大看向镜头，眉毛微微上扬，嘴巴大张，传递出惊叹、佩服的夸赞情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/666_1.jpg',category:'fun'},
{id:'liuliuliu2',label:'666 2',emoji:'🤙',builtInPrompt:'角色面部身体偏向镜头左侧（明确强调）。人物抬起双手，在身前鼓掌，旁边有"666"文字特效。表情：双眼睁大看向镜头，眉毛微微上扬，嘴巴大张露出牙齿，笑容灿烂，传递出热烈喝彩、极度赞赏的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/666_2.jpg',category:'fun'},
{id:'liuliuliu3',label:'666 3',emoji:'🤙',builtInPrompt:'角色面部身体偏向镜头右侧（明确强调），并非完全正对镜头。人物抬起左胳膊伸直，右胳膊屈肘放胸前，两只手都竖起大拇指和小拇指比6，旁边有"666"文字特效。表情：双眼睁大看向镜头右上方，眉毛微微上扬，嘴巴呈O型，传递出惊讶又佩服的夸赞神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/666_3.jpg',category:'fun'},
{id:'xiaoku1',label:'笑哭1',emoji:'🥲',builtInPrompt:'角色面部完全正对镜头。身体头部微微向镜头右边倾斜，人物抬起右手，竖起大拇指指向镜头，脸颊旁有笑到抖动的特效线，姿态放松。表情：双眼眯起看向镜头，眼角挂着泪珠，嘴巴大张露出牙齿，笑容夸张，传递出笑到流泪、哭笑不得的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xiaoku1.jpg',category:'fun'},
{id:'xiaoku2',label:'笑哭2',emoji:'🤣',builtInPrompt:'角色面部完全正对镜头。人物抬起双手，捂住嘴巴，嘴巴大张，手指紧紧并拢。表情：双眼睁大看向镜头，眼角挂着泪珠，嘴巴被手遮挡但能看出上扬的弧度，传递出忍俊不禁、笑到流泪的神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xiaoku2.jpg',category:'fun'},
{id:'xiaoku3',label:'笑哭3',emoji:'😂',builtInPrompt:'角色面部身体偏向镜头左侧（明确强调）微微低头。人物双臂抱在身前，身体微微前倾，姿态放松。表情：双眼眯起，眼角挂着泪珠，嘴巴大张露出牙齿，笑容爽朗，传递出开怀大笑、笑到流泪的情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xiaoku3.jpg',category:'fun'},
{id:'xianqi1',label:'嫌弃1',emoji:'😒',builtInPrompt:'角色身体完全正对镜头，面部偏向镜头左侧（明确强调）。人物双臂交叉抱在胸前，姿态紧绷。表情：双眼眯起，眼神冰冷看向镜头左侧，眉毛紧紧皱起，嘴角紧抿露出牙齿，传递出极度厌恶、不屑的嫌弃神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xianqi1.jpg',category:'fun'},
{id:'xianqi2',label:'嫌弃2',emoji:'😤',builtInPrompt:'角色面部略微偏向镜头右侧，身体偏向镜头左侧（明确强调），并非完全正对镜头。人物双臂交叉抱在胸前，姿态紧绷，头部微微转向一侧，头的旁边有转动头的效果线。表情：双眼眯起看向镜头左下方，眼神轻蔑，眉毛微微蹙起，嘴角向下撇，传递出不耐烦、鄙夷的嫌弃情绪，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xianqi2.jpg',category:'fun'},
{id:'xianqi3',label:'嫌弃3',emoji:'😑',builtInPrompt:'角色面部身体偏向镜头左侧（明确强调）。人物双臂交叉抱在胸前，姿态紧绷。表情：双眼半睁半闭看向镜头右侧，眼神倦怠，眉毛微微蹙起，嘴角向下撇，传递出敷衍、懒得理会的嫌弃神态，纯白背景，保留人物形象特征',referenceImage:'/static/images/emojis/emotions/xianqi3.jpg',category:'fun'},
        ];

        // ─── 形象风格数据 ──────────────────────────────────────────────────
        const BQ_AVATAR_STYLES = [
            {
                id: 'cartoon', label: '卡通风格',
                styleRefImages: ['/static/images/emojis/styles/cartoon-male.png', '/static/images/emojis/styles/cartoon-female.png'],
                styleDesc: 'Q版/chibi卡通贴纸风。严格参考风格图的画风特征：大头小身比例、暖色彩色描边（非纯黑线）、干净线条、柔和赛璐璐上色、明亮饱和配色、圆润可爱五官与大眼高光。仅参考画风技法，不参考风格图中的人物内容和构图。'
            },
            {
                id: 'comic', label: '漫画风格',
                styleRefImages: ['/static/images/emojis/styles/comic-male.png', '/static/images/emojis/styles/comic-female.png'],
                styleDesc: '商业动漫漫画风。严格参考风格图的画风特征：非Q版自然比例、细而干净的深色线稿、平涂为主并配少量阴影面、清晰发丝与适度高光、整体干净利落的二次元贴纸质感。仅参考画风技法，不参考风格图中的人物内容和构图。'
            },
            {
                id: 'threeD', label: '3D风格',
                styleRefImages: ['/static/images/emojis/styles/threeD-male.png', '/static/images/emojis/styles/threeD-female.png'],
                styleDesc: '3D render, 3D illustration, Pixar style, Disney style, volumetric lighting, soft lighting, depth of field, subsurface scattering on skin. The visible upper body should feel proportionally balanced like a stylized 3D character, with rounded shapes, soft edges, sculpted features, and large glistening eyes. HAIR MUST be soft, fluffy, and flowing with natural volume like in Frozen/Tangled/Encanto. Soft fabric clothing with subtle folds. This is a style cue only, not a request to show the full body. ⚠️ CRITICAL: If reference images are provided, the clothing/accessories MUST strictly follow the reference images — do NOT override reference clothing with any default outfit description.'
            }
        ];

        // ─── 全局状态 ─────────────────────────────────────────────────────
        let bqActiveTab = 'avatar';
        let bqAvatarStyle = 'cartoon';
        let bqAvatarCount = 1;
        let bqAvatarImage = null; // base64
        let bqAvatarIdentityImages = []; // 真人补充图，作为额外身份参考
        let bqAvatarReferenceImages = []; // 参考图数组：[{ id, base64, prompt }]，最多3个
        let bqStickerImage = null;
        let bqGifImage = null;
        let bqGifItems = []; // GIF批量配置项：[{id,image,action,animation,loop,effect,format}]
        let bqSelectedEmotions = [];
        let bqStickerCount = 1;
        let bqGifFormat = 'gif';
        let bqGifCount = 1;
        let bqEmotionCategoryFilter = 'all';
        const bqModelByMode = { avatar: 'flash', sticker: 'flash', gif: 'flash' };
        // 每个模块的结果在各自面板内的 inprogress-grid 中展示，不再使用共享数组

        // ─── 初始化 ──────────────────────────────────────────────────────
        function bqInit() {
            bqRenderEmotionGrid();
            bqRefreshModelButtons();
            bqRenderIdentityImages();
            bqRenderReferenceImages();
            bqRenderGifBatchItems();
            // 默认选中卡通风格
            const firstStyleCard = document.querySelector('#bq-avatar-style-cards .bq-emotion-card');
            if (firstStyleCard && !document.querySelector('#bq-avatar-style-cards .bq-emotion-card.selected')) {
                firstStyleCard.classList.add('selected');
            }
            _bqInitialized = true;
        }

        // ─── 子标签页切换 ────────────────────────────────────────────────
        function bqSwitchTab(tabId) {
            bqActiveTab = tabId;
            document.querySelectorAll('.bq-tab-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.bqTab === tabId);
            });
            ['avatar', 'sticker', 'gif'].forEach(t => {
                const panel = document.getElementById('bq-panel-' + t);
                if (panel) panel.classList.toggle('hidden', t !== tabId);
            });
        }

        function bqGetModelLabel(modelType) {
            return modelType === 'pro' ? 'Gemini-3-Pro' : 'Gemini-3.1-Flash';
        }

        function bqGetAlternateModel(modelType) {
            return modelType === 'pro' ? 'flash' : 'pro';
        }

        function bqRefreshModelButtons() {
            ['avatar', 'sticker', 'gif'].forEach(mode => {
                const label = document.getElementById(`bq-${mode}-model-label`);
                if (label) label.textContent = bqGetModelLabel(bqModelByMode[mode]);

                const menu = document.getElementById(`bq-${mode}-model-menu`);
                if (menu) {
                    const alternateModel = bqGetAlternateModel(bqModelByMode[mode]);
                    menu.innerHTML = `<button type="button" onclick="bqSelectModel('${mode}', '${alternateModel}')" class="w-full text-left px-3 py-2 rounded-lg text-sm text-gray-700 hover:bg-gray-50">${bqGetModelLabel(alternateModel)}</button>`;
                }
            });
        }

        function bqCloseModelMenus() {
            ['avatar', 'sticker', 'gif'].forEach(mode => {
                const menu = document.getElementById(`bq-${mode}-model-menu`);
                if (menu) menu.classList.add('hidden');
            });
        }

        function bqToggleModelMenu(mode, event) {
            if (event) event.stopPropagation();
            const menu = document.getElementById(`bq-${mode}-model-menu`);
            if (!menu) return;
            const willOpen = menu.classList.contains('hidden');
            bqCloseModelMenus();
            if (willOpen) menu.classList.remove('hidden');
        }

        function bqSelectModel(mode, modelType) {
            bqModelByMode[mode] = modelType;
            bqRefreshModelButtons();
            bqCloseModelMenus();
        }

        document.addEventListener('click', () => {
            bqCloseModelMenus();
        });

        // ─── 图片上传通用 ─────────────────────────────────────────────────
        function bqFileToBase64(file, callback) {
            const reader = new FileReader();
            reader.onload = () => callback(reader.result);
            reader.readAsDataURL(file);
        }

        function bqShowUploadPreview(zoneId, src) {
            const zone = document.getElementById(zoneId);
            if (!zone) return;
            zone.classList.add('has-image');
            zone.innerHTML = `<img src="${src}" class="w-full h-full object-contain rounded-xl"><button onclick="event.stopPropagation(); bqClearUpload('${zoneId}')" class="absolute top-1 right-1 w-6 h-6 bg-white/80 rounded-full text-gray-400 hover:text-red-500 text-sm flex items-center justify-center shadow">&times;</button>`;
            zone.style.position = 'relative';
        }

        function bqClearUpload(zoneId) {
            const zone = document.getElementById(zoneId);
            if (!zone) return;
            zone.classList.remove('has-image');
            zone.style.position = '';
            if (zoneId === 'bq-avatar-upload') {
                bqAvatarImage = null;
                zone.innerHTML = '<i class="fa-solid fa-cloud-arrow-up text-2xl text-gray-400 mb-2"></i><span class="text-sm text-gray-500">点击或拖拽上传照片</span><span class="text-xs text-gray-400 mt-1">JPG / PNG</span>';
            } else if (zoneId === 'bq-sticker-upload') {
                bqStickerImage = null;
                zone.innerHTML = '<i class="fa-solid fa-image text-2xl text-gray-400 mb-2"></i><span class="text-xs text-gray-500">上传或拖拽形象图片</span>';
            } else if (zoneId === 'bq-gif-upload') {
                bqGifImage = null;
                bqGifItems = [];
                zone.innerHTML = '<i class="fa-solid fa-image text-2xl text-gray-400 mb-2"></i><span class="text-xs text-gray-500">上传或拖拽贴图图片</span>';
                bqRenderGifBatchItems();
            }
        }

        function bqHandleDrop(event, type) {
            const file = event.dataTransfer.files[0];
            if (!file || !file.type.startsWith('image/')) return;
            bqFileToBase64(file, base64 => {
                if (type === 'avatar') { bqAvatarImage = base64; bqShowUploadPreview('bq-avatar-upload', base64); }
                else if (type === 'sticker') { bqStickerImage = base64; bqShowUploadPreview('bq-sticker-upload', base64); }
                else if (type === 'gif') {
                    bqGifImage = base64;
                    bqAddGifBatchItem(base64);
                }
                addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
            });
        }

        function bqOnAvatarUpload(event) {
            const file = event.target.files[0];
            if (!file) return;
            bqFileToBase64(file, base64 => {
                bqAvatarImage = base64;
                bqShowUploadPreview('bq-avatar-upload', base64);
                addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
            });
        }

        function bqResetAvatarEditor() {
            bqClearUpload('bq-avatar-upload');
            bqAvatarIdentityImages = [];
            bqAvatarReferenceImages = [];
            bqAvatarStyle = 'cartoon';
            bqAvatarCount = 1;

            const customPrompt = document.getElementById('bq-avatar-custom-prompt');
            if (customPrompt) customPrompt.value = '';

            const avatarFile = document.getElementById('bq-avatar-file');
            if (avatarFile) avatarFile.value = '';
            const identityFile = document.getElementById('bq-avatar-identity-file');
            if (identityFile) identityFile.value = '';

            bqRenderIdentityImages();
            bqRenderReferenceImages();
            bqRestoreCountBtn('bq-avatar-count-btns', 1);

            const styleCards = document.querySelectorAll('#bq-avatar-style-cards .bq-emotion-card');
            styleCards.forEach((card, idx) => card.classList.toggle('selected', idx === 0));
        }

        function bqRenderIdentityImages() {
            const container = document.getElementById('bq-avatar-identity-container');
            if (!container) return;
            const addDisabled = bqAvatarIdentityImages.length >= 3;
            const itemsHtml = bqAvatarIdentityImages.map(img => `
                <div class="relative w-[60px] h-[60px] rounded-lg border border-gray-200 overflow-hidden group bg-gray-50 cursor-pointer"
                     onclick="document.getElementById('bq-avatar-identity-file-${img.id}').click()"
                     ondragover="event.preventDefault();this.classList.add('dragover')"
                     ondragleave="this.classList.remove('dragover')"
                     ondrop="bqHandleIdentityDrop(event, '${img.id}')">
                    <img src="${img.base64}" class="w-full h-full object-cover">
                    <button onclick="event.stopPropagation();bqCycleIdentityTag('${img.id}')" class="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-white/90 text-[10px] text-gray-700 border border-gray-200 hover:bg-white" title="切换角度标签">${img.tag || '正脸'}</button>
                    <div class="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                        <button onclick="event.stopPropagation();bqRemoveIdentityImage('${img.id}')" class="w-6 h-6 bg-white/90 rounded-full text-red-500 text-xs flex items-center justify-center hover:bg-white">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                    <input type="file" id="bq-avatar-identity-file-${img.id}" accept="image/jpeg,image/png,image/webp" class="hidden" onchange="bqReplaceIdentityImage(event, '${img.id}')">
                </div>
            `).join('');
            const addBtnHtml = `<button type="button" onclick="document.getElementById('bq-avatar-identity-file').click()" ${addDisabled ? 'disabled' : ''} class="w-[60px] h-[60px] rounded-lg border border-dashed ${addDisabled ? 'border-gray-200 text-gray-300 cursor-not-allowed' : 'border-blue-300 text-blue-500 hover:border-blue-400 hover:bg-blue-50'} flex flex-col items-center justify-center transition" ondragover="event.preventDefault();this.classList.add('dragover')" ondragleave="this.classList.remove('dragover')" ondrop="bqHandleIdentityAddDrop(event)"><i class="fa-solid fa-plus text-sm mb-1"></i><span class="text-[10px]">补充图</span></button>`;
            container.innerHTML = itemsHtml + addBtnHtml;
        }

        function bqAddIdentityImageFromFile(file) {
            if (!file) return;
            if (!file.type || !file.type.startsWith('image/')) return;
            if (bqAvatarIdentityImages.length >= 3) {
                alert('最多只能添加3张真人补充图');
                return;
            }
            bqFileToBase64(file, base64 => {
                bqAvatarIdentityImages.push({ id: Date.now() + Math.random(), base64, tag: '正脸' });
                bqRenderIdentityImages();
                addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
            });
        }

        function bqOnIdentityImageUpload(event) {
            const file = event.target.files[0];
            event.target.value = '';
            bqAddIdentityImageFromFile(file);
        }

        function bqHandleIdentityAddDrop(event) {
            event.preventDefault();
            const target = event.currentTarget;
            if (target) target.classList.remove('dragover');
            const file = event.dataTransfer.files[0];
            bqAddIdentityImageFromFile(file);
        }

        function bqReplaceIdentityImage(event, imageId) {
            const file = event.target.files[0];
            event.target.value = '';
            if (!file) return;
            bqFileToBase64(file, base64 => {
                const item = bqAvatarIdentityImages.find(img => img.id == imageId);
                if (item) {
                    item.base64 = base64;
                    bqRenderIdentityImages();
                    addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
                }
            });
        }

        function bqHandleIdentityDrop(event, imageId) {
            event.preventDefault();
            const zone = event.currentTarget;
            if (zone) zone.classList.remove('dragover');
            const file = event.dataTransfer.files[0];
            if (!file || !file.type.startsWith('image/')) return;
            bqFileToBase64(file, base64 => {
                const item = bqAvatarIdentityImages.find(img => img.id == imageId);
                if (item) {
                    item.base64 = base64;
                    bqRenderIdentityImages();
                    addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
                }
            });
        }

        function bqRemoveIdentityImage(imageId) {
            bqAvatarIdentityImages = bqAvatarIdentityImages.filter(img => img.id != imageId);
            bqRenderIdentityImages();
        }

        function bqCycleIdentityTag(imageId) {
            const tags = ['正脸', '侧脸', '半身', '表情'];
            const item = bqAvatarIdentityImages.find(img => img.id == imageId);
            if (!item) return;
            const idx = tags.indexOf(item.tag || '正脸');
            item.tag = tags[(idx + 1) % tags.length];
            bqRenderIdentityImages();
        }
        function bqOnStickerUpload(event) {
            const file = event.target.files[0];
            if (!file) return;
            bqFileToBase64(file, base64 => {
                bqStickerImage = base64;
                bqShowUploadPreview('bq-sticker-upload', base64);
                addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
            });
        }
        function bqOnGifUpload(event) {
            const file = event.target.files[0];
            event.target.value = '';
            if (!file) return;
            bqFileToBase64(file, base64 => {
                bqGifImage = base64;
                bqAddGifBatchItem(base64);
                addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
            });
        }

        function bqBuildGifPromptByConfig(cfg) {
            const action = cfg?.action || '';
            const animation = cfg?.animation || '';
            const loop = cfg?.loop || '';
            const effect = cfg?.effect || '';
            const parts = [action, animation, loop, effect].filter(p => p.trim());
            const customPrompt = parts.length > 0 ? parts.join('，') : '添加活泼有趣的弹跳循环动画效果，让角色看起来充满活力和动感';

            return `请仔细观察上传的这张角色图片。

请生成一张新图片，表现该角色的动态动画帧效果，要求如下：
1. 【形象完全一致】必须严格保持角色的所有视觉特征与上传图完全相同，包括：脸型、五官、发型、发色、肤色、服装、配饰、画风、线条风格。不允许有任何改变。
2. 【动态效果】${customPrompt}
3. 【构图要求——极其重要，最高优先级】
⚠️ 上传图可能存在头顶被裁切的情况——请忽略上传图的构图方式，仅参考其外貌特征。
- 角色必须完整显示，头顶（包括头发最高处）、额头、双耳、双肩、双手都不能被裁切
- 即使上传图中头顶不完整，也必须还原完整头部
- 人物居中，头顶上方至少留出20%空白，左右底部至少15%空白
    4. 【输出要求】输出适合连续动画制作的动态帧
5. 【背景】纯白色背景，干净无装饰。
6. 【画风要求】必须和原图完全相同的画风和绘画技法。
7. 【画布尺寸】必须输出正方形1:1比例的图片。`;
        }

        function bqGetGlobalGifConfig() {
            const last = bqGifItems.length > 0 ? bqGifItems[bqGifItems.length - 1] : null;
            return {
                action: last?.action || '',
                animation: last?.animation || '',
                loop: last?.loop || '',
                effect: last?.effect || '',
                format: last?.format || bqGifFormat || 'gif'
            };
        }

        function bqEnsureGifConfigCard() {
            if (bqGifItems.length > 0) return;
            const cfg = bqGetGlobalGifConfig();
            bqGifItems.push({
                id: `${Date.now()}-${Math.random()}`,
                image: '',
                action: cfg.action || '',
                animation: cfg.animation || '',
                loop: cfg.loop || '',
                effect: cfg.effect || '',
                format: cfg.format || 'gif'
            });
        }

        function bqRenderGifBatchItems() {
            const grid = document.getElementById('bq-gif-batch-grid');
            const info = document.getElementById('bq-gif-batch-info');
            if (!grid || !info) return;

            bqEnsureGifConfigCard();

            const uploadedCount = bqGifItems.filter(it => it.image && String(it.image).trim() !== '').length;
            info.textContent = `已导入 ${uploadedCount} 张图片，当前 ${bqGifItems.length} 张配置卡`;
            grid.classList.remove('hidden');
            grid.innerHTML = `<div class="flex flex-col gap-3">${bqGifItems.map((item, idx) => `
                <div class="relative rounded-xl border border-gray-200 bg-white p-5">
                    <button type="button" onclick="bqRemoveGifBatchItem('${item.id}')" class="absolute top-2 right-2 w-7 h-7 rounded-full bg-white border border-gray-200 text-gray-400 hover:text-red-500 hover:border-red-300 flex items-center justify-center" title="移除该卡片">
                        <i class="fa-solid fa-xmark text-xs"></i>
                    </button>
                    <div class="flex items-start gap-6">
                        <div class="w-[160px]">
                            <div class="font-bold text-gray-800 mb-3">贴图图片</div>
                            <div class="relative w-[160px] h-[160px] rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 cursor-pointer overflow-hidden"
                                 onclick="document.getElementById('bq-gif-batch-file-${item.id}').click()"
                                 ondragover="event.preventDefault();this.classList.add('dragover')"
                                 ondragleave="this.classList.remove('dragover')"
                                 ondrop="bqHandleGifBatchDrop(event, '${item.id}')">
                                ${item.image ? `<img src="${item.image}" class="w-full h-full object-contain bg-white" onclick="event.stopPropagation();showImagePreview('${item.image}')">` : `<div class="w-full h-full flex flex-col items-center justify-center text-gray-400"><i class='fa-solid fa-image text-2xl mb-2'></i><span class='text-xs'>上传或拖拽贴图图片</span></div>`}
                                ${item.image ? `<button type="button" onclick="event.stopPropagation();bqClearGifBatchImage('${item.id}')" class="absolute top-1 right-1 w-6 h-6 bg-white/90 rounded-full text-gray-400 hover:text-red-500 text-sm flex items-center justify-center shadow">&times;</button>` : ''}
                            </div>
                            <input type="file" id="bq-gif-batch-file-${item.id}" accept="image/jpeg,image/png,image/webp" class="hidden" onchange="bqSetGifBatchImage(event, '${item.id}')">
                            <div class="mt-2 flex items-center justify-start text-[11px] text-gray-400">
                                <span>图 ${idx + 1}</span>
                            </div>
                        </div>
                        <div class="flex-1">
                            <div class="font-bold text-gray-800 mb-3">动画配置</div>
                            <div class="grid grid-cols-2 gap-3 mb-4">
                                <div>
                                    <label class="text-xs text-gray-500 mb-1 block">动作描述</label>
                                    <div class="flex gap-1 flex-wrap mb-1">
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','action','摇头晃脑的动作')" class="text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-600 border border-green-200 hover:bg-green-100">摇头晃脑</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','action','开心蹦跳的动作')" class="text-xs px-2 py-0.5 rounded-full bg-pink-50 text-pink-600 border border-pink-200 hover:bg-pink-100">蹦蹦跳跳</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','action','挥手招手动作')" class="text-xs px-2 py-0.5 rounded-full bg-orange-50 text-orange-600 border border-orange-200 hover:bg-orange-100">招手</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','action','双手比心动作')" class="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200 hover:bg-red-100">比心</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','action','愤怒抖动效果')" class="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200 hover:bg-red-100">愤怒抖动</button>
                                    </div>
                                    <input class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" placeholder="描述动作..." value="${item.action || ''}" oninput="bqSetGifBatchField('${item.id}','action',this.value)">
                                </div>
                                <div>
                                    <label class="text-xs text-gray-500 mb-1 block">动画效果</label>
                                    <div class="flex gap-1 flex-wrap mb-1">
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','animation','弹性Q弹回弹效果')" class="text-xs px-2 py-0.5 rounded-full bg-lime-50 text-lime-600 border border-lime-200 hover:bg-lime-100">弹性回弹</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','animation','表情渐变过渡变化')" class="text-xs px-2 py-0.5 rounded-full bg-purple-50 text-purple-600 border border-purple-200 hover:bg-purple-100">表情变化</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','animation','快速震动抖动效果')" class="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200 hover:bg-red-100">快速抖动</button>
                                    </div>
                                    <input class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" placeholder="动画效果..." value="${item.animation || ''}" oninput="bqSetGifBatchField('${item.id}','animation',this.value)">
                                </div>
                                <div>
                                    <label class="text-xs text-gray-500 mb-1 block">循环方式</label>
                                    <div class="flex gap-1 flex-wrap mb-1">
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','loop','流畅的循环动画')" class="text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-600 border border-green-200 hover:bg-green-100">流畅循环</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','loop','来回循环播放')" class="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100">来回循环</button>
                                    </div>
                                    <input class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" placeholder="循环方式..." value="${item.loop || ''}" oninput="bqSetGifBatchField('${item.id}','loop',this.value)">
                                </div>
                                <div>
                                    <label class="text-xs text-gray-500 mb-1 block">特效装饰</label>
                                    <div class="flex gap-1 flex-wrap mb-1">
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','effect','闪烁发光效果')" class="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 border border-amber-200 hover:bg-amber-100">闪烁发光</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','effect','爱心飘落特效')" class="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200 hover:bg-red-100">爱心飘落</button>
                                        <button type="button" onclick="bqSetGifBatchTag('${item.id}','effect','无特效')" class="text-xs px-2 py-0.5 rounded-full bg-gray-50 text-gray-500 border border-gray-200 hover:bg-gray-100">无特效</button>
                                    </div>
                                    <input class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" placeholder="特效装饰..." value="${item.effect || ''}" oninput="bqSetGifBatchField('${item.id}','effect',this.value)">
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `).join('')}</div>`;
        }

        function bqSetGifBatchTag(itemId, field, value) {
            const item = bqGifItems.find(it => it.id == itemId);
            if (!item) return;
            item[field] = value;
            bqRenderGifBatchItems();
        }

        function bqAddGifConfigItem() {
            const cfg = bqGetGlobalGifConfig();
            bqGifItems.push({
                id: `${Date.now()}-${Math.random()}`,
                image: '',
                action: cfg.action || '',
                animation: cfg.animation || '',
                loop: cfg.loop || '',
                effect: cfg.effect || '',
                format: cfg.format || 'gif'
            });
            bqRenderGifBatchItems();
        }

        function bqAddGifBatchItem(imgUrl, config = null) {
            if (!imgUrl) return;
            const cfg = config || bqGetGlobalGifConfig();

            bqEnsureGifConfigCard();
            const emptyItem = bqGifItems.find(it => !it.image || String(it.image).trim() === '');
            if (emptyItem) {
                emptyItem.image = imgUrl;
                if (config) {
                    emptyItem.action = cfg.action || emptyItem.action || '';
                    emptyItem.animation = cfg.animation || emptyItem.animation || '';
                    emptyItem.loop = cfg.loop || emptyItem.loop || '';
                    emptyItem.effect = cfg.effect || emptyItem.effect || '';
                    emptyItem.format = cfg.format || emptyItem.format || 'gif';
                }
                bqRenderGifBatchItems();
                return;
            }

            bqGifItems.push({
                id: `${Date.now()}-${Math.random()}`,
                image: imgUrl,
                action: cfg.action || '',
                animation: cfg.animation || '',
                loop: cfg.loop || '',
                effect: cfg.effect || '',
                format: cfg.format || 'gif'
            });
            bqRenderGifBatchItems();
        }

        function bqSetGifBatchImage(event, itemId) {
            const file = event.target.files && event.target.files[0];
            event.target.value = '';
            if (!file) return;
            bqFileToBase64(file, base64 => {
                const item = bqGifItems.find(it => it.id == itemId);
                if (!item) return;
                item.image = base64;
                if (!bqGifImage) bqGifImage = base64;
                bqRenderGifBatchItems();
                addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
            });
        }

        function bqHandleGifBatchDrop(event, itemId) {
            event.preventDefault();
            const zone = event.currentTarget;
            if (zone) zone.classList.remove('dragover');
            const file = event.dataTransfer.files && event.dataTransfer.files[0];
            if (!file || !file.type || !file.type.startsWith('image/')) return;
            bqFileToBase64(file, base64 => {
                const item = bqGifItems.find(it => it.id == itemId);
                if (!item) return;
                item.image = base64;
                if (!bqGifImage) bqGifImage = base64;
                bqRenderGifBatchItems();
                addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
            });
        }

        function bqClearGifBatchImage(itemId) {
            const item = bqGifItems.find(it => it.id == itemId);
            if (!item) return;
            item.image = '';
            bqRenderGifBatchItems();
        }

        function bqSetGifBatchField(itemId, field, value) {
            const item = bqGifItems.find(it => it.id == itemId);
            if (!item) return;
            item[field] = value;
        }

        function bqSetGifBatchFormat(itemId, fmt) {
            const item = bqGifItems.find(it => it.id == itemId);
            if (!item) return;
            item.format = fmt;
            bqRenderGifBatchItems();
        }

        function bqRemoveGifBatchItem(itemId) {
            bqGifItems = bqGifItems.filter(it => it.id != itemId);
            if (!bqGifItems.length) bqGifImage = null;
            bqEnsureGifConfigCard();
            bqRenderGifBatchItems();
        }

        function bqClearGifBatchItems() {
            bqGifItems = [];
            bqGifImage = null;
            bqEnsureGifConfigCard();
            bqRenderGifBatchItems();
        }

        function bqSendStickerTaskToGif(batchNum, taskId) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            if (!entry) { alert('未找到任务'); return; }
            const snapshot = (entry.resultSnapshots || []).find(r => r.task_id === taskId);
            const images = (snapshot?.result_urls || []).filter(u => u && u !== 'failed');
            if (!images.length) { alert('当前任务还没有可用的生成图'); return; }

            bqSwitchTab('gif');
            images.forEach(url => bqAddGifBatchItem(url));
            bqGifImage = images[0] || bqGifImage;
            bqRenderGifBatchItems();
            showView('view-biaoqing');
            alert(`已加入 GIF 配置：${images.length} 张`);
        }

        function bqGetInlineBatchImageUrls(batchNum) {
            const info = bqInlineMap[batchNum];
            if (!info || !info.slotRefs) return [];
            const urls = [];
            const seen = new Set();
            info.slotRefs.forEach(ref => {
                const slot = document.getElementById(ref.slotId);
                if (!slot) return;
                const img = slot.querySelector('img');
                const src = img && img.src ? String(img.src).trim() : '';
                if (!src || src.endsWith('#') || seen.has(src)) return;
                seen.add(src);
                urls.push(src);
            });
            return urls;
        }

        function bqSendInlineBatchToGif(batchNum) {
            const urls = bqGetInlineBatchImageUrls(batchNum);
            if (!urls.length) {
                alert('当前任务卡还没有可用的生成图');
                return;
            }
            bqSwitchTab('gif');
            urls.forEach(url => bqAddGifBatchItem(url));
            bqGifImage = urls[0] || bqGifImage;
            bqRenderGifBatchItems();
            showView('view-biaoqing');
            alert(`已将任务${String(batchNum).padStart(2, '0')}的 ${urls.length} 张图加入 GIF 配置卡`);
        }

        // ─── 参考图管理功能 ────────────────────────────────────────────────
        function bqAddReferenceImage() {
            if (bqAvatarReferenceImages.length >= 3) {
                alert('最多只能添加3个参考图');
                return;
            }
            const refId = Date.now() + Math.random();
            bqAvatarReferenceImages.push({ id: refId, base64: null, prompt: '' });
            bqRenderReferenceImages();
        }

        function bqRenderReferenceImages() {
            const container = document.getElementById('bq-avatar-references-container');
            container.innerHTML = bqAvatarReferenceImages.map((ref, idx) => `
                <div class="relative flex flex-col gap-2">
                    <div class="relative w-[140px] h-[140px] bg-gray-50 rounded-lg border border-gray-200 flex items-center justify-center overflow-hidden group cursor-pointer"
                         id="bq-avatar-ref-${ref.id}"
                         onclick="document.getElementById('bq-avatar-ref-file-${ref.id}').click()"
                         ondragover="event.preventDefault();this.classList.add('dragover')"
                         ondragleave="this.classList.remove('dragover')"
                         ondrop="bqHandleRefDrop(event, '${ref.id}')">
                        ${ref.base64 
                            ? `<img src="${ref.base64}" class="w-full h-full object-contain">`
                            : `<div class="flex flex-col items-center justify-center text-gray-400">
                                <i class="fa-solid fa-image text-2xl mb-1"></i>
                                <span class="text-xs">参考图${idx + 1}</span>
                                <span class="text-[10px] text-gray-300 mt-1">点击或拖拽上传</span>
                            </div>`
                        }
                        <div class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                            <button onclick="event.stopPropagation();document.getElementById('bq-avatar-ref-file-${ref.id}').click()" class="w-8 h-8 bg-white/90 rounded-full flex items-center justify-center text-sm text-blue-600 hover:bg-white" title="上传图片">
                                <i class="fa-solid fa-upload text-xs"></i>
                            </button>
                            ${ref.base64 ? `<button onclick="event.stopPropagation();bqAnalyzeRefImage(${ref.id})" class="w-8 h-8 bg-white/90 rounded-full flex items-center justify-center text-sm text-purple-600 hover:bg-white" title="AI识别">
                                <i class="fa-solid fa-wand-magic-sparkles text-xs"></i>
                            </button>` : ''}
                            <button onclick="event.stopPropagation();bqRemoveReferenceImage('${ref.id}')" class="w-8 h-8 bg-white/90 rounded-full flex items-center justify-center text-sm text-red-600 hover:bg-white" title="删除">
                                <i class="fa-solid fa-trash text-xs"></i>
                            </button>
                        </div>
                        <input type="file" id="bq-avatar-ref-file-${ref.id}" accept="image/jpeg,image/png,image/webp" class="hidden" onchange="bqOnRefImageUpload(event, '${ref.id}')">
                    </div>
                    <textarea id="bq-avatar-ref-prompt-${ref.id}" class="w-[140px] bg-gray-50 border border-gray-200 rounded-lg p-2 text-xs h-16 resize-none focus:outline-none focus:border-blue-400" placeholder="描述服装、配饰、发型等（勿含姿态）" title="优先描述服装、帽子、配饰、眼镜、道具；若参考图有人物，也可补充稳定的发型发色和发饰；不要提及姿态、动作、身体朝向等" oninput="bqUpdateRefImagePrompt('${ref.id}')">${ref.prompt || ''}</textarea>
                </div>
            `).join('');
        }

        function bqOnRefImageUpload(event, refId) {
            const file = event.target.files[0];
            if (!file) return;
            bqFileToBase64(file, base64 => {
                const ref = bqAvatarReferenceImages.find(r => r.id == refId);
                if (ref) {
                    ref.base64 = base64;
                    bqRenderReferenceImages();
                    addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
                }
            });
        }

        function bqHandleRefDrop(event, refId) {
            event.preventDefault();
            const zone = document.getElementById(`bq-avatar-ref-${refId}`);
            if (zone) zone.classList.remove('dragover');
            const file = event.dataTransfer.files[0];
            if (!file || !file.type.startsWith('image/')) return;
            bqFileToBase64(file, base64 => {
                const ref = bqAvatarReferenceImages.find(r => r.id == refId);
                if (ref) {
                    ref.base64 = base64;
                    bqRenderReferenceImages();
                    addToGallery({ url: base64, imageType: 'uploaded' }, 'biaoqing');
                }
            });
        }

        function bqUpdateRefImagePrompt(refId) {
            const promptEl = document.getElementById(`bq-avatar-ref-prompt-${refId}`);
            const ref = bqAvatarReferenceImages.find(r => r.id == refId);
            if (ref && promptEl) {
                ref.prompt = promptEl.value;
            }
        }

        function bqRemoveReferenceImage(refId) {
            bqAvatarReferenceImages = bqAvatarReferenceImages.filter(r => r.id != refId);
            bqRenderReferenceImages();
        }

        function bqAnalyzeRefImage(refId) {
            const ref = bqAvatarReferenceImages.find(r => r.id == refId);
            if (!ref || !ref.base64) return;
            
            const promptEl = document.getElementById(`bq-avatar-ref-prompt-${ref.id}`);
            if (promptEl) {
                promptEl.value = '分析中...';
                promptEl.disabled = true;
            }
            
            // 调用后端API分析参考图 — 优先识别服装配饰，若有人物可补充稳定发型信息
            fetch('/api/analyze-image', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    image: ref.base64,
                    analyse_mode: 'reference_clothing'  // 服装/配饰优先，人物图可补充发型，不识别姿态动作
                })
            })
            .then(async resp => {
                const data = await resp.json();
                if (!resp.ok || !data.success) {
                    throw new Error(data.error || '分析失败');
                }
                return data;
            })
            .then(data => {
                if (promptEl) {
                    promptEl.value = data.analysis || '分析失败，请手动输入';
                    promptEl.disabled = false;
                    ref.prompt = promptEl.value;
                }
            })
            .catch(err => {
                if (promptEl) {
                    promptEl.value = `分析失败：${err.message || '请手动输入'}`;
                    promptEl.disabled = false;
                }
            });
        }

        function bqAnalyzeAvatarIdentity() {
            if (!bqAvatarImage) { alert('请先上传真人主图'); return; }
            const btn = document.getElementById('bq-avatar-analyze-btn');
            const promptEl = document.getElementById('bq-avatar-custom-prompt');
            if (btn) {
                btn.disabled = true;
                btn.textContent = '识别中...';
                btn.classList.add('opacity-60', 'cursor-not-allowed');
            }

            fetch('/api/analyze-identity', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: bqAvatarImage })
            })
            .then(async resp => {
                const data = await resp.json();
                styleDesc: '3D render, 3D illustration, Pixar style, Disney style, volumetric lighting, soft lighting, depth of field, subsurface scattering on skin. The visible upper body should feel proportionally balanced like a stylized 3D character, with rounded shapes, soft edges, sculpted features, and large glistening eyes. HAIR MUST be soft, fluffy, and flowing with natural volume like in Frozen/Tangled/Encanto. Soft fabric clothing with subtle folds. This is a style cue only, not a request to show the full body. ⚠️ CRITICAL: If reference images are provided, the clothing/accessories MUST strictly follow the reference images — do NOT override reference clothing with any default outfit description.'
                return data;
            })
            .then(data => {
                const keywords = (data.analysis || '').trim();
                if (!keywords || !promptEl) return;
                const current = (promptEl.value || '').trim();
                promptEl.value = current ? `${current}；${keywords}` : keywords;
            })
            .catch(err => {
                console.error('外貌识别失败:', err);
                alert(`外貌识别失败：${err.message || '请稍后重试'}`);
            })
            .finally(() => {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'AI识别外貌';
                    btn.classList.remove('opacity-60', 'cursor-not-allowed');
                }
            });
        }

        // ─── 风格/数量/格式选择 ──────────────────────────────────────────
        function bqSelectAvatarStyle(styleId, el) {
            bqAvatarStyle = styleId;
            document.querySelectorAll('#bq-avatar-style-cards .bq-emotion-card').forEach(c => c.classList.remove('selected'));
            el.classList.add('selected');
        }
        function bqSelectAvatarCount(n, btn) {
            bqAvatarCount = n;
            document.querySelectorAll('#bq-avatar-count-btns .bq-cnt-btn').forEach(b => {
                b.classList.remove('border-blue-500','text-blue-600','font-bold','bg-blue-50');
                b.classList.add('border-gray-200','text-gray-600');
            });
            btn.classList.remove('border-gray-200','text-gray-600');
            btn.classList.add('border-blue-500','text-blue-600','font-bold','bg-blue-50');
        }
        function bqSelectStickerCount(n, btn) {
            bqStickerCount = n;
            document.querySelectorAll('#bq-sticker-count-btns .bq-cnt-btn').forEach(b => {
                b.classList.remove('border-blue-500','text-blue-600','font-bold','bg-blue-50');
                b.classList.add('border-gray-200','text-gray-600');
            });
            btn.classList.remove('border-gray-200','text-gray-600');
            btn.classList.add('border-blue-500','text-blue-600','font-bold','bg-blue-50');
        }
        function bqSelectGifCount(n, btn) {
            bqGifCount = n;
            document.querySelectorAll('#bq-gif-count-btns .bq-cnt-btn').forEach(b => {
                b.classList.remove('border-blue-500','text-blue-600','font-bold','bg-blue-50');
                b.classList.add('border-gray-200','text-gray-600');
            });
            btn.classList.remove('border-gray-200','text-gray-600');
            btn.classList.add('border-blue-500','text-blue-600','font-bold','bg-blue-50');
        }
        function bqSelectGifFormat(fmt, btn) {
            bqGifFormat = fmt;
            document.querySelectorAll('.bq-fmt-btn').forEach(b => {
                b.classList.remove('border-blue-500','text-blue-600','font-bold','bg-blue-50');
                b.classList.add('border-gray-200','text-gray-600');
            });
            btn.classList.remove('border-gray-200','text-gray-600');
            btn.classList.add('border-blue-500','text-blue-600','font-bold','bg-blue-50');
        }
        function bqSetGifTag(field, value) {
            if (bqGifItems.length === 0) bqAddGifConfigItem();
            const last = bqGifItems[bqGifItems.length - 1];
            if (!last) return;
            last[field] = value;
            bqRenderGifBatchItems();
        }

        // ─── 表情网格渲染 ────────────────────────────────────────────────
        function bqRenderEmotionGrid() {
            const grid = document.getElementById('bq-emotion-grid');
            if (!grid) return;
            let filtered = BQ_EMOTIONS;
            if (bqEmotionCategoryFilter !== 'all') {
                filtered = BQ_EMOTIONS.filter(e => e.category === bqEmotionCategoryFilter);
            }

            grid.innerHTML = filtered.map(e => {
                const sel = bqSelectedEmotions.includes(e.id) ? 'selected' : '';
                const safePrompt = (e.builtInPrompt || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                return `<div class="bq-emotion-card ${sel} relative" onclick="bqToggleEmotion('${e.id}')">
                    <div class="h-[90px] overflow-hidden bg-gray-50 flex items-center justify-center">
                        <img src="${e.referenceImage}" class="w-full h-full object-contain" draggable="false" onerror="this.parentElement.innerHTML='<span class=\\'text-2xl\\'>${e.emoji}</span>'">
                    </div>
                    <div class="relative text-xs py-1 bg-white text-gray-600 font-medium border-t border-gray-100 px-1">
                        <span class="block w-full text-center truncate pr-4">${e.label}</span>
                        <button type="button" class="absolute right-1 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 hover:text-gray-500 flex items-center justify-center" title="查看内置提示词" onclick="event.stopPropagation();bqShowEmotionPrompt('${e.id}', this)" onmouseleave="bqHideEmotionPrompt()">
                            <i class="fa-regular fa-eye text-[10px]"></i>
                        </button>
                    </div>
                </div>`;
            }).join('');

            bqUpdateEmotionSelectionInfo();
        }

        function bqGetOrCreateEmotionPromptPopup() {
            let popup = document.getElementById('bq-emotion-prompt-global');
            if (!popup) {
                popup = document.createElement('div');
                popup.id = 'bq-emotion-prompt-global';
                popup.className = 'bq-emotion-prompt-pop hidden';
                document.body.appendChild(popup);
            }
            return popup;
        }

        function bqShowEmotionPrompt(emotionId, anchorEl) {
            const emotion = BQ_EMOTIONS.find(e => e.id === emotionId);
            if (!emotion || !anchorEl) return;

            const popup = bqGetOrCreateEmotionPromptPopup();
            const text = emotion.builtInPrompt || '暂无内置提示词';
            popup.textContent = text;
            popup.classList.remove('hidden');

            const rect = anchorEl.getBoundingClientRect();
            const popupRect = popup.getBoundingClientRect();
            const margin = 8;
            let left = rect.right - popupRect.width;
            let top = rect.top - popupRect.height - margin;

            if (left < margin) left = margin;
            if (left + popupRect.width > window.innerWidth - margin) {
                left = window.innerWidth - popupRect.width - margin;
            }
            if (top < margin) top = rect.bottom + margin;
            if (top + popupRect.height > window.innerHeight - margin) {
                top = Math.max(margin, window.innerHeight - popupRect.height - margin);
            }

            popup.style.left = `${left}px`;
            popup.style.top = `${top}px`;
        }

        function bqHideEmotionPrompt() {
            const popup = document.getElementById('bq-emotion-prompt-global');
            if (popup) popup.classList.add('hidden');
        }

        function bqFilterEmotionCategory(cat) {
            bqEmotionCategoryFilter = cat;
            document.querySelectorAll('#bq-emotion-category-filters .filter-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.cat === cat);
            });
            bqRenderEmotionGrid();
        }

        function bqToggleEmotion(id) {
            const idx = bqSelectedEmotions.indexOf(id);
            if (idx >= 0) bqSelectedEmotions.splice(idx, 1);
            else bqSelectedEmotions.push(id);
            bqRenderEmotionGrid();
        }

        function bqSelectAllEmotions() {
            let filtered = BQ_EMOTIONS;
            if (bqEmotionCategoryFilter !== 'all') filtered = BQ_EMOTIONS.filter(e => e.category === bqEmotionCategoryFilter);
            filtered.forEach(e => { if (!bqSelectedEmotions.includes(e.id)) bqSelectedEmotions.push(e.id); });
            bqRenderEmotionGrid();
        }
        function bqDeselectAllEmotions() {
            if (bqEmotionCategoryFilter === 'all') bqSelectedEmotions = [];
            else {
                const catIds = BQ_EMOTIONS.filter(e => e.category === bqEmotionCategoryFilter).map(e => e.id);
                bqSelectedEmotions = bqSelectedEmotions.filter(id => !catIds.includes(id));
            }
            bqRenderEmotionGrid();
        }
        function bqNormalizeEmotionName(text) {
            return (text || '').toString().trim().toLowerCase().replace(/\s+/g, '');
        }
        function bqSelectEmotionByName() {
            const input = document.getElementById('bq-emotion-name-input');
            if (!input) return;
            const raw = (input.value || '').trim();
            if (!raw) {
                alert('请输入表情名称');
                return;
            }

            const tokens = raw
                .split(/[，,、；;\n\r]+/)
                .map(t => bqNormalizeEmotionName(t))
                .filter(Boolean);

            if (tokens.length === 0) {
                alert('请输入有效的表情名称');
                return;
            }

            const found = [];
            const missed = [];

            tokens.forEach(keyword => {
                const exact = BQ_EMOTIONS.find(e => bqNormalizeEmotionName(e.label) === keyword);
                const fuzzy = exact || BQ_EMOTIONS.find(e => bqNormalizeEmotionName(e.label).includes(keyword));
                if (fuzzy) found.push(fuzzy);
                else missed.push(keyword);
            });

            if (found.length === 0) {
                alert('未找到对应表情，请检查名称是否正确');
                return;
            }

            found.forEach(item => {
                if (!bqSelectedEmotions.includes(item.id)) bqSelectedEmotions.push(item.id);
            });

            const hasCrossCategory = bqEmotionCategoryFilter !== 'all' && found.some(item => item.category !== bqEmotionCategoryFilter);
            if (hasCrossCategory) {
                bqFilterEmotionCategory('all');
            } else {
                bqRenderEmotionGrid();
            }

            const firstFound = found[0];
            const card = document.querySelector(`#bq-emotion-grid .bq-emotion-card[onclick*="${firstFound.id}"]`);
            if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });

            if (missed.length > 0) {
                alert(`以下名称未匹配到：${missed.join('、')}`);
            }

            input.value = '';
            input.placeholder = `本次已选择 ${found.length} 项`;
        }
        function bqUpdateEmotionSelectionInfo() {
            const el = document.getElementById('bq-emotion-selection-info');
            if (el) el.textContent = `已选 ${bqSelectedEmotions.length} 个表情`;
        }

        // ─── 提示词构建 ──────────────────────────────────────────────────
        function bqBuildAvatarPrompt() {
            const style = BQ_AVATAR_STYLES.find(s => s.id === bqAvatarStyle);
            const customPrompt = (document.getElementById('bq-avatar-custom-prompt')?.value || '').trim();
            const hasReferenceClothing = bqAvatarReferenceImages && bqAvatarReferenceImages.some(ref => ref.base64);
            const allowFullBody = /全身|全身像|全身照|full\s*body|full-body/i.test(customPrompt);

            const compositionRule = allowFullBody ? `🚨 MANDATORY OUTPUT FORMAT — READ THIS FIRST BEFORE LOOKING AT ANY IMAGES:
You MUST output a FULL-BODY character portrait with these EXACT specifications:
- The ENTIRE character must be visible from head to feet (including shoes)
- There is at least 20% BLANK WHITE SPACE above the top of the head/hair
- There is at least 10% blank space on left and right, and at least 12% blank space below the feet
- NOTHING is cropped: full hair, full face, full torso, full arms/hands, full legs, full feet/shoes

⚠️ CRITICAL: The input photo may be half-body or cropped. You must IGNORE the photo's framing completely. The photo is ONLY for identifying who this person is (their face), NOT for composition/framing.

OUTPUT CANVAS: Square 1:1 aspect ratio. The final image should look like a full-body character sticker on a white background with clear margins around the whole figure.` : `🚨 MANDATORY OUTPUT FORMAT — READ THIS FIRST BEFORE LOOKING AT ANY IMAGES:
You MUST output a HALF-BODY character portrait with these EXACT specifications:
- The character occupies only about 60% of the image height, centered vertically
- There is at least 25% BLANK WHITE SPACE above the top of the head/hair
- There is at least 10% blank space on left, right, and bottom
- The ENTIRE head is visible: full hair (including top), forehead, ears, chin — NOTHING is cropped
- The character is drawn from roughly waist-up

⚠️ CRITICAL: The input photo may show a person with the top of their head cropped. You must IGNORE the photo's framing completely. RECONSTRUCT the full head shape and hair. The photo is ONLY for identifying who this person is (their face), NOT for composition/framing.

OUTPUT CANVAS: Square 1:1 aspect ratio. The final image should look like a CHARACTER STICKER on a white background — small character in the center, lots of white space around, like a LINE sticker or WhatsApp sticker.`;

            const compositionLock = allowFullBody
                ? 'COMPOSITION LOCK: The output MUST be full-body. You must show the complete character from head to feet. Do NOT crop legs or feet. Keep clear white margins around the character.'
                : 'COMPOSITION LOCK: The output MUST remain waist-up / half-body only. Do NOT show knees, legs, full body, or shoes. Do NOT zoom out to include extra body parts. If a full-body composition appears, that output is wrong.';
            const proportionLock = allowFullBody
                ? 'PROPORTION LOCK: Maintain coherent full-body anatomy. Head, shoulders, torso, hips, legs, and feet must be naturally connected and proportionally consistent.'
                : 'PROPORTION LOCK: Maintain a coherent upper-body anatomy. The shoulders, torso length, arm length, and head-to-torso relationship must look naturally consistent within a half-body portrait. Do not compress the lower torso or fabricate mismatched full-body proportions.';

                return `${compositionRule}

---

        IMAGE PRIORITY RULES:
        1. The REAL PERSON PHOTO is the PRIMARY identity reference and has the HIGHEST priority — extract the person's facial appearance ONLY.
        2. ANY secondary reference images are SECONDARY references ONLY for:
           • Clothing items (shirts, pants, dresses, coats, etc.)
           • Accessories (jewelry, hats, scarves, glasses, etc.)
           • Props (bags, objects held)
           • Pets or companions
           • Color schemes and patterns
           ⚠️ CRITICAL — ABSOLUTELY DO NOT extract or copy from secondary references:
           • Body pose, posture, stance, arm position, leg position, shoulder tilt
           • Body orientation or direction the person is facing
           • Facial expression, gaze, head tilt, head orientation
           • Hand positions or gestures
           ANY human-related body language or positioning
        3. Style reference images are ONLY for drawing style, rendering, coloring, and line quality.
        4. If any secondary reference has human figures, ONLY extract the clothing/accessories/objects from them. Completely ignore any human body positioning or poses.

    ${hasReferenceClothing ? `🚨 CLOTHING OVERRIDE RULE (HIGHEST PRIORITY WHEN REFERENCE IMAGES EXIST):
    - If secondary reference images are provided, the outfit in the final image MUST come from those reference images.
    - DO NOT use clothing from the real person photo.
    - DO NOT invent, simplify, or replace outfit details from style defaults.
    - Keep key garments, colors, patterns, accessories, and visible wearable items aligned with the reference images.` : ''}

TASK: Convert the real person into an illustration matching the style reference art style.

STYLE: ${style ? style.styleDesc : ''}

        IDENTITY: Preserve facial identity with high fidelity — face shape, eyes, eyelids, eyebrows, nose, lip shape, smile line, jawline, hairstyle, hairline, hair color, skin tone, age impression, and distinguishing features such as glasses, moles, dimples, bangs, or facial proportions.
        IDENTITY CONSISTENCY RULE: The generated illustration should be immediately recognizable as the same person from the uploaded real photo, not just a generic pretty character.
        REFERENCE USAGE: Secondary reference images may influence clothing, hat, jewelry, glasses style, pets, props, color palette, decorative elements, and supporting companion elements, but must NOT replace the person's facial identity or pose.

    ${compositionLock}
    ${proportionLock}
    POSE: Facing camera directly, standing naturally, gentle smile. COMPLETELY INDEPENDENT from any reference photos' poses. Never copy body pose, positioning, stance, or body orientation from reference images. Even if reference shows a different pose, ignore it completely.
BACKGROUND: Pure solid white (#FFFFFF).
${customPrompt ? `ADDITIONAL DETAILS: ${customPrompt}` : ''}`;
        }

        function bqBuildStickerPrompt(emotionId) {
            const emotion = BQ_EMOTIONS.find(e => e.id === emotionId);
            if (!emotion) return '';
            const builtInPrompt = emotion.builtInPrompt || '';
            const isFullBodyEmotion = /全身完整展示/.test(builtInPrompt);
            const compositionRequirement = isFullBodyEmotion
                ? `    7. 【构图要求——极其重要，最高优先级】输出全身像。
⚠️ 必须完整展示人物全身：从头顶到双脚（含鞋）全部入画，不得裁切腿部或脚部。
⚠️ 上传图的构图方式无约束力，即使上传图是半身，也必须输出全身。
- 角色必须完整显示在画面内，头顶（包括头发最高处、发饰）、额头、双耳、双肩、双手、双腿、双脚都不能被裁切
- 人物居中，头顶上方至少留出15%的空白边距，左右和底部至少10%
- 人物不要撑满画面，要像站在白色空间中央一样，四周有充足留白`
                : `    7. 【构图要求——极其重要，最高优先级】输出半身像。
⚠️ 仅当内置提示词明确要求“全身”时才允许输出全身；当前任务未明确全身，必须保持半身构图。
⚠️ 禁止生成全身：不得出现膝盖、双腿、双脚或鞋子。
⚠️ 上传的形象图可能存在头顶被裁切的情况——请完全忽略上传图的构图方式，仅参考其外貌特征。
- 角色必须完整显示在画面内，头顶（包括头发最高处、发饰）、额头、双耳、双肩、双手都不能被裁切
- 即使上传图中头顶不完整，也必须在生成图中还原完整的头部
- 人物居中，头顶上方至少留出20%的空白边距，左右和底部至少15%
- 人物不要撑满画面，要像站在白色空间中央一样，四周有充足留白`;
            return `请仔细观察上传的这张角色形象图，提取角色的外貌特征。

    ⚠️ 【重要前提】上传的形象图仅用于提取"外貌特征"（脸型、五官、发型、发色、肤色、服装、配饰、道具、宠物/陪伴元素、画风），绝对不代表最终的姿势、动作、面部朝向。请勿模仿或复制上传图中角色的站姿和朝向，动作和朝向完全由下方"表情和动作"描述决定。

请生成一张新图片，要求如下：

    1. 【外貌特征与元素不变】必须严格保持角色的以下信息与上传图完全相同：脸型、五官（眼睛形状、瞳孔颜色、鼻子、嘴巴）、发型、发色、肤色、服装、配饰、道具、宠物/陪伴元素、身体比例。这些特征与元素不允许有任何改变。

    2. 【道具/宠物强约束】若上传图中出现道具（如书本、玩偶、包、杯子等）或宠物/陪伴元素，生成图中必须保留并与角色一同出现；仅允许随动作做合理位置变化，禁止删除、替换或凭空新增。

    3. 【画风不变】必须和原图完全相同的画风和绘画技法（线条风格、上色方式、描边粗细、色彩风格），不要改变艺术风格。

    4. 【表情和动作——最高优先级创作指令，必须精准执行每一个细节】：
${emotion.builtInPrompt}
⚠️ 上述动作描述中指定的面部朝向（如"偏向镜头左侧"、"偏向镜头右侧"、"并非完全正对镜头"等）和身体姿势，是最高优先级指令，必须严格执行。上传的形象图中角色的朝向和姿势对生成结果没有任何约束力。

    5. 【全身体态动作——极其重要，必须强制执行】：
⚠️ 整个身体的姿态、朝向、重心、肩膀高度、身体倾斜角度、腿部站姿都必须严格按照上述动作描述执行。
⚠️ 禁止使用默认的"正面站立"姿势——身体姿态必须活泼、动态、自然地配合表情和手部动作。
⚠️ 如果动作描述中提到"倾斜"、"前倾"、"侧向"、"耸肩"、"弯曲"等，必须充分体现这些身体动态，让整体看起来不呆板、有表现力。
⚠️ 即使是简单的表情，身体也要有微妙的变化（例如微微倾斜、肩膀高度调整、重心转移）来配合情绪。

    6. 【着装安全约束——全身动作时必须执行】：
⚠️ 当动作要求出现全身或包含腿部时，禁止出现下半身裸露、内裤外露、走光、裸腿到臀根等不合规表现。
⚠️ 下装必须完整、得体、可见且清晰（如长裤、短裤、短裙、长裙等）。
⚠️ 允许露腿的例外场景：穿裙子或短裤时可自然露出腿部，但必须保持正常穿着状态，禁止任何裸露/走光效果。
⚠️ 若上方动作描述与本条冲突，以本条着装安全约束为准。

${compositionRequirement}

    8. 【背景要求】纯白色背景，干净无装饰。
    9. 【画布尺寸】必须输出正方形1:1比例的图片。`;
        }

        function bqBuildGifPrompt() {
            return bqBuildGifPromptByConfig(bqGetGlobalGifConfig());
        }

        // ─── 跨模块图片传递 ──────────────────────────────────────────────
        function bqSendToSticker(imgUrl) {
            bqStickerImage = imgUrl;
            bqSwitchTab('sticker');
            bqShowUploadPreview('bq-sticker-upload', imgUrl);
            bqSelectedEmotions = [];
            bqFilterEmotionCategory('all');
        }
        function bqSendToGif(imgUrl) {
            bqGifImage = imgUrl;
            bqSwitchTab('gif');
            bqAddGifBatchItem(imgUrl);
        }

        // 辅助：恢复数量按钮选中态
        function bqRestoreCountBtn(containerId, count) {
            const container = document.getElementById(containerId);
            if (!container) return;
            container.querySelectorAll('.bq-cnt-btn').forEach(b => {
                const isActive = parseInt(b.dataset.count) === count;
                b.classList.toggle('border-blue-500', isActive);
                b.classList.toggle('text-blue-600', isActive);
                b.classList.toggle('font-bold', isActive);
                b.classList.toggle('bg-blue-50', isActive);
                b.classList.toggle('border-gray-200', !isActive);
                b.classList.toggle('text-gray-600', !isActive);
            });
        }

        function bqReEditFromProgress(imgUrl, batchNum) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            const es = entry && entry.editState;

            if (es && es.mode === 'avatar') {
                bqAvatarImage = es.refImage;
                bqAvatarIdentityImages = (es.identityImages || []).map((it, idx) => {
                    if (typeof it === 'string') return { id: `${Date.now()}-${idx}-${Math.random()}`, base64: it, tag: '正脸' };
                    return { id: `${Date.now()}-${idx}-${Math.random()}`, base64: it.base64, tag: it.tag || '正脸' };
                }).filter(it => !!it.base64);
                // 恢复参考图及其描述
                bqAvatarReferenceImages = (es.referenceImages || []).map((ref, idx) => {
                    if (typeof ref === 'string') return { id: `${Date.now()}-${idx}-${Math.random()}`, base64: ref, prompt: '' };
                    return { id: `${Date.now()}-${idx}-${Math.random()}`, base64: ref.base64 || ref, prompt: ref.prompt || '' };
                }).filter(ref => !!ref.base64);
                bqSwitchTab('avatar');
                bqShowUploadPreview('bq-avatar-upload', es.refImage);
                bqRenderIdentityImages();
                bqRenderReferenceImages();
                // 恢复风格
                bqAvatarStyle = es.styleId;
                document.querySelectorAll('#bq-avatar-style-cards .bq-emotion-card').forEach(c => {
                    const sid = c.getAttribute('onclick')?.match(/bqSelectAvatarStyle\('(\w+)'/)?.[1];
                    c.classList.toggle('selected', sid === es.styleId);
                });
                // 恢复自定义提示词
                const promptEl = document.getElementById('bq-avatar-custom-prompt');
                if (promptEl) promptEl.value = es.customPrompt || '';
                // 恢复数量
                bqAvatarCount = es.count;
                bqRestoreCountBtn('bq-avatar-count-btns', es.count);
            } else if (es && es.mode === 'sticker') {
                bqStickerImage = es.refImage;
                bqSwitchTab('sticker');
                bqShowUploadPreview('bq-sticker-upload', es.refImage);
                // 恢复已选表情
                bqSelectedEmotions = [...(es.selectedEmotions || [])];
                bqRenderEmotionGrid();
                const info = document.getElementById('bq-emotion-selection-info');
                if (info) info.innerText = `已选 ${bqSelectedEmotions.length} 个表情`;
                // 恢复数量
                bqStickerCount = es.count;
                bqRestoreCountBtn('bq-sticker-count-btns', es.count);
            } else if (es && es.mode === 'gif') {
                bqSwitchTab('gif');
                bqGifItems = (es.gifItems || []).map((it, idx) => ({
                    id: `${Date.now()}-${idx}-${Math.random()}`,
                    image: it.image || es.refImage,
                    action: it.action || '',
                    animation: it.animation || '',
                    loop: it.loop || '',
                    effect: it.effect || '',
                    format: it.format || (es.format || 'gif')
                })).filter(it => !!it.image);
                if (bqGifItems.length === 0 && es.refImage) {
                    bqGifItems = [{
                        id: `${Date.now()}-${Math.random()}`,
                        image: es.refImage,
                        action: es.action || '',
                        animation: es.animation || '',
                        loop: es.loop || '',
                        effect: es.effect || '',
                        format: es.format || 'gif'
                    }];
                }
                bqGifImage = bqGifItems[0]?.image || es.refImage || null;
                bqRenderGifBatchItems();
                bqGifFormat = es.format || 'gif';
                // 恢复数量
                bqGifCount = es.count;
                bqRestoreCountBtn('bq-gif-count-btns', es.count);
            } else {
                // 无 editState 时回退到简单模式
                const userPrompt = (entry && entry.tasks && entry.tasks[0] && entry.tasks[0].user_prompt) || '';
                if (userPrompt.startsWith('表情包')) {
                    bqStickerImage = imgUrl; bqSwitchTab('sticker'); bqShowUploadPreview('bq-sticker-upload', imgUrl);
                } else if (userPrompt.startsWith('GIF')) {
                    bqGifImage = imgUrl; bqSwitchTab('gif'); bqAddGifBatchItem(imgUrl);
                } else {
                    bqAvatarImage = imgUrl; bqSwitchTab('avatar'); bqShowUploadPreview('bq-avatar-upload', imgUrl);
                }
            }
            showView('view-biaoqing');
        }

        // ─── 快速修改弹窗 ────────────────────────────────────────────────
        let _bqEditBatchNum = null;
        let _bqEditImgUrl = null;
        let _bqDetailEditState = null;

        function bqGetOriginalRefImageByEntry(entry) {
            if (!entry) return '';
            if (entry.editState?.refImage) return entry.editState.refImage;
            const task0 = entry.tasks?.[0] || {};
            const mode = bqGetModeFromEntry(entry);
            if (mode === 'avatar') {
                return (task0.character_image_urls || [])[0]
                    || (task0.ref_image_urls || [])[0]
                    || '';
            }
            return (task0.ref_image_urls || [])[0] || '';
        }

        function bqOpenEditModal(imgUrl, batchNum) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            if (!entry || !entry.editState) { alert('无法获取原始配置'); return; }
            const originalRefImg = bqGetOriginalRefImageByEntry(entry);
            _bqEditBatchNum = batchNum;
            _bqEditImgUrl = originalRefImg || imgUrl;
            const titleEl = document.getElementById('bqEditModalTitle');
            const confirmBtn = document.getElementById('bqEditModalConfirmBtn');
            if (titleEl) titleEl.textContent = '重新编辑';
            if (confirmBtn) confirmBtn.textContent = '确认重新编辑';
            const es = entry.editState;
            const container = document.getElementById('bqEditModalContent');
            const cntBtnHtml = (cur) => [1,2,4].map(n => `<button onclick="this.parentNode.querySelectorAll('button').forEach(b=>{b.classList.remove('border-blue-500','text-blue-600','font-bold','bg-blue-50');b.classList.add('border-gray-200','text-gray-600')});this.classList.remove('border-gray-200','text-gray-600');this.classList.add('border-blue-500','text-blue-600','font-bold','bg-blue-50')" data-count="${n}" class="bq-cnt-btn px-5 py-1.5 border-2 ${n === cur ? 'border-blue-500 text-blue-600 font-bold bg-blue-50' : 'border-gray-200 text-gray-600'} rounded-md text-sm transition">${n} 张</button>`).join('');

            // 顶部展示原始参考图，保证重新编辑回到原始配置上下文
            const headerHtml = `<div class="flex gap-4 mb-4">
                <img src="${_bqEditImgUrl || ''}" class="w-24 h-24 rounded-lg object-contain border border-gray-200 bg-gray-50">
                <div class="flex-1">
                    <div class="text-xs text-gray-400 mb-1">基于原始参考图与当前配置重新编辑</div>
                    <div class="text-sm text-gray-600 font-medium">${es.mode === 'avatar' ? '形象生成' : es.mode === 'sticker' ? '表情包生成' : 'GIF 动图生成'}</div>
                </div>
            </div>`;

            if (es.mode === 'avatar') {
                const styles = BQ_AVATAR_STYLES.map(s =>
                    `<div class="bq-emotion-card w-[72px] cursor-pointer ${s.id === es.styleId ? 'selected' : ''}" onclick="this.parentNode.querySelectorAll('.bq-emotion-card').forEach(c=>c.classList.remove('selected'));this.classList.add('selected');this.dataset.val='${s.id}'" data-val="${s.id}">
                        <div class="h-[54px] overflow-hidden"><img src="/static/images/emojis/styles/${s.id}.png" class="w-full h-full object-cover" draggable="false"></div>
                        <div class="text-center text-xs py-1 bg-white text-gray-600 font-medium border-t border-gray-100">${s.label}</div>
                    </div>`).join('');
                container.innerHTML = headerHtml + `
                    <div class="font-medium text-gray-700 text-sm mb-2">选择风格</div>
                    <div class="flex gap-2 flex-wrap mb-4" id="bq-edit-style-cards">${styles}</div>
                    <div class="font-medium text-gray-700 text-sm mb-2">自定义提示词</div>
                    <textarea id="bq-edit-custom-prompt" class="w-full bg-gray-50 border border-gray-200 rounded-lg p-3 text-sm h-16 resize-none focus:outline-none focus:border-blue-400 mb-4" placeholder="如：戴眼镜，短发……">${es.customPrompt || ''}</textarea>
                    <div class="font-medium text-gray-700 text-sm mb-2">生成数量</div>
                    <div class="flex gap-2" id="bq-edit-count-btns">${cntBtnHtml(es.count)}</div>`;
            } else if (es.mode === 'sticker') {
                const selSet = new Set(es.selectedEmotions || []);
                const emotionCards = BQ_EMOTIONS.map(em =>
                    `<div class="bq-emotion-card cursor-pointer ${selSet.has(em.id) ? 'selected' : ''}" onclick="this.classList.toggle('selected')" data-eid="${em.id}">
                        <div class="h-[52px] overflow-hidden"><img src="${em.referenceImage}" class="w-full h-full object-cover" draggable="false"></div>
                        <div class="text-center text-[10px] py-1 bg-white text-gray-500 truncate">${em.emoji} ${em.label}</div>
                    </div>`).join('');
                container.innerHTML = headerHtml + `
                    <div class="font-medium text-gray-700 text-sm mb-2">选择表情 <span class="text-xs text-gray-400 font-normal">（点击切换选中）</span></div>
                    <div class="grid grid-cols-5 gap-1.5 max-h-[280px] overflow-y-auto pr-1 mb-4" id="bq-edit-emotion-grid" style="scrollbar-width:thin">${emotionCards}</div>
                    <div class="font-medium text-gray-700 text-sm mb-2">每个表情生成数量</div>
                    <div class="flex gap-2" id="bq-edit-count-btns">${cntBtnHtml(es.count)}</div>`;
            } else if (es.mode === 'gif') {
                container.innerHTML = headerHtml + `
                    <div class="grid grid-cols-2 gap-3 mb-4">
                        <div><label class="text-xs text-gray-500 mb-1 block">动作描述</label><input id="bq-edit-action" class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" value="${es.action || ''}"></div>
                        <div><label class="text-xs text-gray-500 mb-1 block">动画效果</label><input id="bq-edit-animation" class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" value="${es.animation || ''}"></div>
                        <div><label class="text-xs text-gray-500 mb-1 block">循环方式</label><input id="bq-edit-loop" class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" value="${es.loop || ''}"></div>
                        <div><label class="text-xs text-gray-500 mb-1 block">特效装饰</label><input id="bq-edit-gifEffect" class="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400" value="${es.effect || ''}"></div>
                    </div>
                    <div class="flex items-center gap-3 mb-4">
                        <span class="text-sm text-gray-600 font-medium">格式：</span>
                        ${['gif','mp4'].map(f => `<button onclick="this.parentNode.querySelectorAll('button').forEach(b=>{b.classList.remove('border-blue-500','text-blue-600','font-bold','bg-blue-50');b.classList.add('border-gray-200','text-gray-600')});this.classList.remove('border-gray-200','text-gray-600');this.classList.add('border-blue-500','text-blue-600','font-bold','bg-blue-50')" data-fmt="${f}" class="bq-edit-fmt-btn px-4 py-1 border-2 ${f === (es.format||'gif') ? 'border-blue-500 text-blue-600 font-bold bg-blue-50' : 'border-gray-200 text-gray-600'} rounded-md text-sm transition">${f.toUpperCase()}</button>`).join('')}
                    </div>
                    <div class="font-medium text-gray-700 text-sm mb-2">生成数量</div>
                    <div class="flex gap-2" id="bq-edit-count-btns">${cntBtnHtml(es.count)}</div>`;
            }

            document.getElementById('bqEditModal').classList.remove('hidden');
        }

        function bqCloseEditModal() {
            document.getElementById('bqEditModal').classList.add('hidden');
            _bqEditBatchNum = null;
            _bqEditImgUrl = null;
        }

        function bqGetTaskRepresentativeImage(batchNum, taskId) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            if (!entry) return '';
            const snapshot = (entry.resultSnapshots || []).find(r => r.task_id === taskId);
            const resultImg = (snapshot?.result_urls || []).find(url => url && url !== 'failed' && url !== '');
            if (resultImg) return resultImg;
            const task = (entry.tasks || []).find(t => t.task_id === taskId);
            if (task?.ref_image_urls?.length) return task.ref_image_urls[0];
            return entry.editState?.refImage || '';
        }

        function bqOpenReEditTask(batchNum, taskId) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            const imgUrl = bqGetOriginalRefImageByEntry(entry) || bqGetTaskRepresentativeImage(batchNum, taskId);
            if (!imgUrl) { alert('当前没有可用于重新编辑的图片'); return; }
            bqOpenEditModal(imgUrl, batchNum);
        }

        function bqOpenDetailEditModal(batchNum, taskId, slotIdx = 1) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            const task = entry?.tasks?.find(t => t.task_id === taskId);
            if (!entry || !task) { alert('无法获取当前任务'); return; }
            let imgUrl = '';
            const snapshot = (entry.resultSnapshots || []).find(r => r.task_id === taskId);
            if (snapshot?.result_urls?.[slotIdx - 1]) {
                imgUrl = snapshot.result_urls[slotIdx - 1];
            }
            if (!imgUrl) imgUrl = bqGetTaskRepresentativeImage(batchNum, taskId);
            _bqDetailEditState = { batchNum, taskId, slotIdx, imgUrl };
            const preview = document.getElementById('bqDetailEditPreview');
            if (preview) {
                preview.innerHTML = `
                    <img src="${imgUrl || ''}" class="w-24 h-24 rounded-lg object-contain border border-gray-200 bg-gray-50">
                    <div class="flex-1">
                        <div class="text-xs text-gray-400 mb-1">当前任务</div>
                        <div class="text-sm text-gray-700 font-medium mb-2">${task.user_prompt || '未填写需求描述'}</div>
                        <div class="text-xs text-gray-400">仅支持通过补充提示词描述来细化结果。</div>
                    </div>`;
            }
            const promptEl = document.getElementById('bqDetailEditPrompt');
            if (promptEl) promptEl.value = '';
            document.getElementById('bqDetailEditModal').classList.remove('hidden');
        }

        function bqCloseDetailEditModal() {
            document.getElementById('bqDetailEditModal').classList.add('hidden');
            _bqDetailEditState = null;
        }

        function bqSetTaskSlotLoading(batchNum, taskId, slotIdx) {
            const progressSlot = document.getElementById(`bq-res-img-b${batchNum}-task-${taskId}-${slotIdx}`);
            if (progressSlot) {
                const loader = progressSlot.querySelector('.bq-img-loader');
                const img = progressSlot.querySelector('img');
                if (img) { img.src = ''; img.classList.remove('opacity-100'); img.classList.add('opacity-0'); }
                if (loader) {
                    loader.style.display = 'flex';
                    loader.style.opacity = '1';
                    loader.innerHTML = '<img src="/static/loading.gif" style="width:120px;height:50px;" /><span class="text-xs">正在生成</span>';
                }
            }
            const inlineSlot = document.getElementById(`bq-inline-b${batchNum}-t${taskId}-${slotIdx}`);
            if (inlineSlot) {
                inlineSlot.dataset.done = 'false';
                inlineSlot.innerHTML = '<div class="flex flex-col items-center justify-center text-gray-400"><img src="/static/loading.gif" style="width:120px;height:50px;" /><span class="text-xs">生成中</span></div>';
            }
        }

        function bqUpdateStoredTaskResult(batchNum, taskId, resultUrls, slotIdx = null) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            if (!entry) return;
            const snapshots = entry.resultSnapshots || [];
            const idx = snapshots.findIndex(r => r.task_id === taskId);
            let mergedUrls = resultUrls;
            if (slotIdx !== null) {
                const oldUrls = idx >= 0 ? [...(snapshots[idx].result_urls || [])] : [];
                oldUrls[slotIdx - 1] = resultUrls[0] || 'failed';
                mergedUrls = oldUrls;
            }
            const payload = { task_id: taskId, result_urls: mergedUrls };
            if (idx >= 0) snapshots[idx] = payload;
            else snapshots.push(payload);
            entry.resultSnapshots = snapshots;
        }

        async function bqPollTemporaryBatch(tempBatchNum, originalBatchNum, originalTaskId, slotIdx) {
            const response = await fetch(`/api/status?batch_id=${tempBatchNum}`);
            if (!response.ok) throw new Error('轮询失败');
            const data = await response.json();
            const total = data.total || 0;
            const completed = data.completed || 0;
            const tempResult = (data.results || []).find(r => r.task_id === 1);
            if (total > 0 && completed >= total && tempResult) {
                const resultUrls = tempResult.result_urls || [];
                bqUpdateStoredTaskResult(originalBatchNum, originalTaskId, resultUrls, slotIdx);
                const entry = allTasks.find(e => e.taskNumber === originalBatchNum);
                const merged = (entry?.resultSnapshots || []).find(r => r.task_id === originalTaskId)?.result_urls || [];
                const resultPayload = [{ task_id: originalTaskId, result_urls: merged }];
                bqUpdateImagesInView(resultPayload, originalBatchNum);
                bqUpdateInlineSlots(resultPayload, originalBatchNum);
                return true;
            }
            return false;
        }

        async function bqConfirmDetailEdit() {
            if (!_bqDetailEditState) return;
            const detailText = (document.getElementById('bqDetailEditPrompt')?.value || '').trim();
            if (!detailText) { alert('请填写细节修改描述'); return; }

            const { batchNum, taskId, slotIdx, imgUrl } = _bqDetailEditState;
            const origEntry = allTasks.find(e => e.taskNumber === batchNum);
            const origTask = origEntry?.tasks?.find(t => t.task_id === taskId);
            const mode = origEntry?.editState?.mode || bqGetModeFromEntry(origEntry);
            if (!origEntry || !origTask) { alert('无法获取任务信息'); return; }

            // ─── 关闭弹窗 ────────────────────────────────────────────────
            bqCloseDetailEditModal();

            const detailTextLower = detailText.toLowerCase();
            const allowReframe = detailTextLower.includes('全身') || detailTextLower.includes('改成全身') || detailTextLower.includes('拉远') || detailTextLower.includes('远景');
            const framingLock = allowReframe
                ? '【构图处理】用户已明确提出改变景别，可按用户要求调整构图。'
                : '【构图锁定（最高优先级）】必须保持与编辑基图相同的镜头景别与构图。若基图为半身像，输出必须继续保持半身像，禁止扩展为全身像，禁止无关的拉远取景或新增身体部位。';

            const strictDetailPrompt = `${origTask.prompt}\n\n【细节修改任务】${detailText}\n【最小改动原则】只修改上面点名的细节，未提及部分（人物身份特征、衣着主体、姿态、构图比例、背景风格）必须保持不变。\n${framingLock}`;

            const rootBatchNum = (origEntry?.editState?.rootBatchNum || origEntry?.editState?.originalBatchNum || batchNum);
            const detailEditIndex = allTasks.filter(e => {
                const es = e?.editState || {};
                return !!es.detailModifyNote && (es.rootBatchNum || es.originalBatchNum || e.taskNumber) === rootBatchNum;
            }).length + 1;
            const detailTitle = detailEditIndex > 1 ? `细节修改${detailEditIndex}` : '细节修改';

            // ─── 创建新任务数据 ────────────────────────────────────────────────
            const patchTask = {
                ...origTask,
                task_id: 1,
                prompt: strictDetailPrompt,
                user_prompt: detailTitle,
                edit_image_url: imgUrl || origTask.edit_image_url || null,
                generate_count: 1
            };

            const newBatchNum = await bqReserveTaskNumber();

            // ─── 创建新任务条目 ────────────────────────────────────────────────
            const now = new Date();
            const previewImgs = imgUrl ? [imgUrl] : [];
            const newEditState = {
                mode: mode,
                modelType: origEntry.editState?.modelType || bqModelByMode[mode] || 'flash',
                detailModifyNote: detailText,
                isDetailEdit: true,
                detailEditIndex,
                rootBatchNum,
                originalBatchNum: batchNum,
                originalTaskId: taskId,
                originalImgUrl: imgUrl
            };
            const newEntry = {
                taskNumber: newBatchNum,
                tasks: [patchTask],
                status: '进行中',
                category: bqModeCategory[mode] || '表情动态',
                createdAt: now.toLocaleString('zh-CN'),
                createdAtMs: now.getTime(),
                previewImgs: previewImgs,
                progressPct: 0,
                resultSnapshots: [],
                editState: newEditState
            };

            // 添加到任务列表
            allTasks.push(newEntry);
            if (typeof saveTaskRecord === 'function') saveTaskRecord(newEntry);
            renderTaskList();

            // ─── 在对应模块的内联结果区创建加载槽位 ────────────────────────────────────────────────
            const inlineContainerMap = { avatar: 'bq-avatar-inprogress', sticker: 'bq-sticker-inprogress', gif: 'bq-gif-inprogress' };
            const inlineGridMap = { avatar: 'bq-avatar-inprogress-grid', sticker: 'bq-sticker-inprogress-grid', gif: 'bq-gif-inprogress-grid' };
            bqShowInlineLoading(inlineContainerMap[mode], inlineGridMap[mode], [patchTask], newBatchNum);

            // ─── 发起生成请求 ────────────────────────────────────────────────
            const submitResp = await fetch('/api/generate-emoji', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tasks: [patchTask],
                    batch_id: newBatchNum,
                    category: bqModeCategory[mode] || '表情动态',
                    mode,
                    model_type: newEditState.modelType
                })
            });

            if (!submitResp.ok) {
                alert('细节修改请求失败');
                newEntry.status = '失败';
                renderTaskList();
                return;
            }

            // ─── 轮询结果并在原页面显示 ────────────────────────────────────────────────
            let attempts = 0;
            const poll = async () => {
                attempts += 1;
                try {
                    const response = await fetch(`/api/status?batch_id=${newBatchNum}`);
                    if (!response.ok) throw new Error('轮询失败');
                    const data = await response.json();
                    const total = data.total || 0;
                    const completed = data.completed || 0;
                    const result = (data.results || []).find(r => r.task_id === 1);

                    if (total > 0 && completed >= total) {
                        newEntry.progressPct = 100;
                        newEntry.status = '已完成';

                        if (result && result.result_urls?.length) {
                            // 保存结果到新任务
                            newEntry.resultSnapshots.push({
                                task_id: 1,
                                result_urls: result.result_urls
                            });
                            newEntry.previewImgs = bqBuildEmojiPreviewImages(newEntry);

                            // 在原生成页面显示结果
                            const resultPayload = [{ task_id: 1, result_urls: result.result_urls }];
                            bqUpdateImagesInView(resultPayload, newBatchNum);
                            bqUpdateInlineSlots(resultPayload, newBatchNum);
                        } else {
                            newEntry.status = '生成失败';
                        }

                        renderTaskList();
                        bqUpdateModeTaskList(mode);
                        return;
                    }

                    // 更新进度
                    newEntry.progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;
                    renderTaskList();

                } catch (error) {
                    console.error('轮询错误:', error);
                    if (attempts > 30) {
                        newEntry.status = '轮询失败';
                        renderTaskList();
                        return;
                    }
                }

                if (attempts < 60) setTimeout(poll, 2000);
            };

            poll();
        }

        async function bqConfirmEdit() {
            const origEntry = allTasks.find(e => e.taskNumber === _bqEditBatchNum);
            if (!origEntry || !origEntry.editState) return;
            const es = origEntry.editState;

            // 读取弹窗中修改后的值
            const countBtn = document.querySelector('#bq-edit-count-btns .bq-cnt-btn.border-blue-500');
            const newCount = countBtn ? parseInt(countBtn.dataset.count) : es.count;

            let tasks = [];
            let newEditState = {};
            let mode = es.mode;

            if (mode === 'avatar') {
                const styleCard = document.querySelector('#bq-edit-style-cards .bq-emotion-card.selected');
                const styleId = styleCard ? styleCard.dataset.val : es.styleId;
                const customPrompt = (document.getElementById('bq-edit-custom-prompt')?.value || '').trim();
                const style = BQ_AVATAR_STYLES.find(s => s.id === styleId);
                if (!style) { alert('请选择风格'); return; }

                // 临时设置全局变量以复用 bqBuildAvatarPrompt
                const _s = bqAvatarStyle; const _p = document.getElementById('bq-avatar-custom-prompt')?.value;
                bqAvatarStyle = styleId;
                if (document.getElementById('bq-avatar-custom-prompt')) document.getElementById('bq-avatar-custom-prompt').value = customPrompt;
                const prompt = bqBuildAvatarPrompt();
                bqAvatarStyle = _s;
                if (document.getElementById('bq-avatar-custom-prompt')) document.getElementById('bq-avatar-custom-prompt').value = _p || '';

                for (let i = 0; i < newCount; i++) {
                    tasks.push({
                        task_id: i + 1, prompt, user_prompt: '形象生成 - ' + style.label,
                        ref_image_urls: [_bqEditImgUrl], style_image_urls: style.styleRefImages,
                        character_image_urls: [_bqEditImgUrl, ...(es.identityImages || []).map(it => typeof it === 'string' ? it : it.base64).filter(Boolean)], character_user_image_urls: [], style_user_image_urls: [],
                        style_text: '', edit_image_url: null, generate_count: 1
                    });
                }
                newEditState = { mode: 'avatar', refImage: _bqEditImgUrl, identityImages: es.identityImages || [], styleId, customPrompt, count: newCount, modelType: es.modelType || 'flash' };

            } else if (mode === 'sticker') {
                const selectedCards = document.querySelectorAll('#bq-edit-emotion-grid .bq-emotion-card.selected');
                const emotionIds = Array.from(selectedCards).map(c => c.dataset.eid);
                if (emotionIds.length === 0) { alert('请至少选择一个表情'); return; }

                let taskIdx = 0;
                emotionIds.forEach(emotionId => {
                    const emotion = BQ_EMOTIONS.find(e => e.id === emotionId);
                    if (!emotion) return;
                    taskIdx++;
                    tasks.push({
                        task_id: taskIdx, prompt: bqBuildStickerPrompt(emotionId),
                        user_prompt: '表情包 - ' + emotion.label,
                        ref_image_urls: [_bqEditImgUrl], style_image_urls: [],
                        character_image_urls: [], character_user_image_urls: [], style_user_image_urls: [],
                        style_text: '', edit_image_url: null, generate_count: newCount
                    });
                });
                newEditState = { mode: 'sticker', refImage: _bqEditImgUrl, selectedEmotions: emotionIds, count: newCount, modelType: es.modelType || 'flash' };

            } else if (mode === 'gif') {
                const action = document.getElementById('bq-edit-action')?.value || '';
                const animation = document.getElementById('bq-edit-animation')?.value || '';
                const loop = document.getElementById('bq-edit-loop')?.value || '';
                const effect = document.getElementById('bq-edit-gifEffect')?.value || '';
                const fmtBtn = document.querySelector('.bq-edit-fmt-btn.border-blue-500');
                const fmt = fmtBtn ? fmtBtn.dataset.fmt : (es.format || 'gif');

                const parts = [action, animation, loop, effect].filter(p => p.trim());
                const customPrompt = parts.length > 0 ? parts.join('，') : '添加活泼有趣的弹跳循环动画效果，让角色看起来充满活力和动感';
                const fmtLabel = fmt === 'gif' ? 'GIF动画' : 'MP4视频';
                const prompt = `请仔细观察上传的这张角色图片。\n\n请生成一张新图片，表现该角色的动态动画帧效果，要求如下：\n1. 【形象完全一致】必须严格保持角色的所有视觉特征与上传图完全相同，包括：脸型、五官、发型、发色、肤色、服装、配饰、画风、线条风格。不允许有任何改变。\n2. 【动态效果】${customPrompt}\n3. 【构图要求——极其重要，最高优先级】\n⚠️ 上传图可能存在头顶被裁切的情况——请忽略上传图的构图方式，仅参考其外貌特征。\n- 角色必须完整显示，头顶（包括头发最高处）、额头、双耳、双肩、双手都不能被裁切\n- 即使上传图中头顶不完整，也必须还原完整头部\n- 人物居中，头顶上方至少留出20%空白，左右底部至少15%空白\n4. 【输出格式】适合制作${fmtLabel}的动态帧\n5. 【背景】纯白色背景，干净无装饰。\n6. 【画风要求】必须和原图完全相同的画风和绘画技法。\n7. 【画布尺寸】必须输出正方形1:1比例的图片。`;

                for (let i = 0; i < newCount; i++) {
                    tasks.push({
                        task_id: i + 1, prompt, user_prompt: 'GIF动图',
                        ref_image_urls: [_bqEditImgUrl], style_image_urls: [],
                        character_image_urls: [], character_user_image_urls: [], style_user_image_urls: [],
                        style_text: '', edit_image_url: null, generate_count: 1
                    });
                }
                newEditState = { mode: 'gif', refImage: _bqEditImgUrl, action, animation, loop, effect, format: fmt, count: newCount, modelType: es.modelType || 'flash' };
            }

            if (tasks.length === 0) { alert('没有有效的任务'); return; }

            // 发起新的生成批次
            const thisTaskNumber = await bqReserveTaskNumber();
            const isFirstBatch = (activeGenerationBatch === null && pendingBatchQueue.length === 0);

            fetch('/api/generate-emoji', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tasks,
                    batch_id: thisTaskNumber,
                    mode,
                    category: bqModeCategory[mode] || '表情动态',
                    model_type: es.modelType || bqModelByMode[mode] || 'flash'
                })
            })
            .then(async response => {
                if (!response.ok) { alert('生成请求失败'); return; }
                const newEntry = bqAddTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队', newEditState);
                if (typeof saveTaskRecord === 'function' && newEntry) {
                    saveTaskRecord(newEntry);
                }
                if (isFirstBatch) {
                    activeGenerationBatch = { taskNumber: thisTaskNumber, tasks };
                    currentGeneratingTaskId = 1;
                    startPolling();
                } else {
                    pendingBatchQueue.push({ taskNumber: thisTaskNumber, tasks });
                }
                renderInProgressCards();

                const bqProgressView = document.getElementById('view-bq-progress');
                if (bqProgressView && !bqProgressView.classList.contains('hidden')) {
                    bqCurrentDetailBatchNum = thisTaskNumber;
                    bqOpenProgressView(thisTaskNumber);
                }
            })
            .catch(error => { alert('请求异常：' + error.message); });

            bqCloseEditModal();
        }

        function _bqRenderCardsInto(container, tasks, snapshots, batchNum) {
            if (!tasks || tasks.length === 0) return;
            const sorted = [...tasks].sort((a, b) => (a.task_id || 0) - (b.task_id || 0));
            sorted.forEach((task, idx) => {
                const taskId = task.task_id;
                const generateCount = task.generate_count || 1;
                const promptLabel = task.user_prompt || '未填写需求描述';
                const snapshot = snapshots ? snapshots.find(r => r.task_id === taskId) : null;
                const isFirst = idx === 0;
                const gridCols = generateCount === 1 ? 'grid-cols-1 max-w-xs' : generateCount === 2 ? 'grid-cols-2' : 'grid-cols-4';
                const slotsHtml = Array.from({length: generateCount}, (_, i) => {
                    const slotIdx = i + 1;
                    const slotId = `bq-res-img-b${batchNum}-task-${taskId}-${slotIdx}`;
                    return `<div class="aspect-square bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-center relative overflow-hidden group" id="${slotId}">
                        <div class="bq-img-loader absolute inset-0 flex flex-col items-center justify-center text-gray-400 bg-gray-50 z-10 transition-opacity">
                            <img src="/static/loading.gif" style="width:120px;height:50px;" />
                            <span class="text-xs">${isFirst ? '正在生成' : '正在排队'}</span>
                        </div>
                        <img src="" class="w-full h-full object-contain opacity-0 transition-opacity duration-500 cursor-pointer" onclick="if(this.src)showImagePreview(this.src)">
                        <div class="absolute bottom-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                            <a href="#" download="bq_${taskId}_${slotIdx}.png" onclick="event.stopPropagation()" class="bg-black/70 hover:bg-black text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="下载"><i class="fa-solid fa-download"></i></a>
                            <button onclick="event.stopPropagation();var img=this.closest('.group').querySelector('img');if(img&&img.src)bqOpenDetailEditModal(${batchNum}, ${taskId}, ${slotIdx})" class="bg-amber-500/80 hover:bg-amber-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="细节修改"><i class="fa-solid fa-pen-to-square"></i></button>
                        </div>
                    </div>`;
                }).join('');
                const card = `<div class="fade-enter bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-4" id="bq-task-card-${taskId}" data-task-id="${taskId}">
                    <div class="flex gap-6">
                        <div class="shrink-0 w-36">
                            <div class="flex items-center gap-2 mb-2 flex-wrap"><div class="text-sm font-bold text-gray-700">需求${taskId}</div><button onclick="event.stopPropagation();bqOpenReEditTask(${batchNum}, ${taskId})" class="text-xs px-2 py-1 rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100">重新编辑</button></div>
                            <p class="text-xs text-gray-500 mb-3 leading-relaxed">${promptLabel}</p>
                        </div>
                        <div class="flex-1"><div class="grid ${gridCols} gap-3">${slotsHtml}</div></div>
                    </div>
                </div>`;
                container.insertAdjacentHTML('beforeend', card);
            });
        }

        // ─── 任务列表集成 ────────────────────────────────────────────────
        function bqBuildEmojiPreviewImages(entry) {
            if (!entry) return [];
            const mode = bqGetModeFromEntry(entry);
            const previews = [];
            const pushIfValid = (img) => {
                if (!img || img === 'failed' || previews.includes(img) || previews.length >= 2) return;
                previews.push(img);
            };

            if (mode === 'avatar') {
                // 形象生成预览：主图真人照片 + 生成图
                const mainPhoto = entry.editState?.refImage
                    || (entry.tasks?.[0]?.character_image_urls || [])[0]
                    || (entry.tasks?.[0]?.ref_image_urls || [])[0]
                    || '';
                pushIfValid(mainPhoto);

                const snapshots = entry.resultSnapshots || [];
                for (const snap of snapshots) {
                    const generated = (snap.result_urls || []).find(u => u && u !== 'failed');
                    if (generated) {
                        pushIfValid(generated);
                        break;
                    }
                }

                // 兜底：若还不足2张，补参考图
                if (previews.length < 2) {
                    (entry.tasks || []).forEach(t => {
                        (t.ref_image_urls || []).forEach(pushIfValid);
                        (t.character_image_urls || []).forEach(pushIfValid);
                    });
                }
                return previews.slice(0, 2);
            }

            // 表情包 / GIF：优先展示生成结果前两张
            if (mode === 'sticker' || mode === 'gif') {
                const snapshots = entry.resultSnapshots || [];
                for (const snap of snapshots) {
                    for (const u of (snap.result_urls || [])) {
                        pushIfValid(u);
                        if (previews.length >= 2) break;
                    }
                    if (previews.length >= 2) break;
                }
                // 尚未生成时兜底：显示输入参考图
                if (previews.length === 0) {
                    (entry.tasks || []).forEach(t => {
                        (t.ref_image_urls || []).forEach(pushIfValid);
                    });
                }
                return previews.slice(0, 2);
            }

            // 其它模块保持原有逻辑
            (entry.tasks || []).forEach(t => {
                (t.ref_image_urls || []).forEach(pushIfValid);
                if (t.edit_image_url) pushIfValid(t.edit_image_url);
            });
            return previews.slice(0, 2);
        }

        function bqAddTaskToList(taskNumber, tasks, initialStatus, editState) {
            const now = new Date();
            const pad = n => String(n).padStart(2, '0');
            const createdAt = `${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
            const mode = (editState && editState.mode) || 'avatar';
            const newEntry = {
                taskNumber, tasks,
                status: initialStatus || '进行中',
                category: bqModeCategory[mode] || '表情动态',
                createdAt, createdAtMs: now.getTime(),
                previewImgs: [], progressPct: 0, resultSnapshots: [],
                editState: editState || null
            };
            newEntry.previewImgs = bqBuildEmojiPreviewImages(newEntry);
            allTasks.push(newEntry);
            renderTaskList();
            // 更新对应模块的任务卡片列表
            bqUpdateModeTaskList(mode);
            return newEntry;
        }

        // ─── 生成发起 ────────────────────────────────────────────────────
        async function bqStartAvatarGeneration() {
            if (!bqAvatarImage) { alert('请先上传一张照片'); return; }
            const style = BQ_AVATAR_STYLES.find(s => s.id === bqAvatarStyle);
            if (!style) { alert('请选择风格'); return; }

            const prompt = bqBuildAvatarPrompt();
            
            // 构建参考图提示词
            let refImagePrompts = [];
            if (bqAvatarReferenceImages && bqAvatarReferenceImages.length > 0) {
                refImagePrompts = bqAvatarReferenceImages
                    .filter(ref => ref.base64 && ref.prompt?.trim())
                    .map(ref => ref.prompt.trim());
            }
            // 强化参考图服装的优先级指示
            const hasRefImages = bqAvatarReferenceImages && bqAvatarReferenceImages.length > 0 && bqAvatarReferenceImages.some(r => r.base64);
            const refPriorityNote = hasRefImages 
                ? '\n⚠️ CLOTHING & ACCESSORIES PRIORITY — MANDATORY:\nThe clothing, accessories, and visual elements MUST be extracted from and strictly follow the reference images provided. These are the PRIMARY sources for fashion details. Do NOT use any default outfit descriptions from style instructions if reference images are available. The reference images have HIGHEST priority for clothing and accessories.'
                : '';
            const refPromptText = refImagePrompts.length > 0 ? '\n参考图描述：' + refImagePrompts.join('；') : '';
            const identityTagText = bqAvatarIdentityImages.length > 0
                ? '\n真人补充图角度信息：' + bqAvatarIdentityImages.map((img, idx) => `图${idx + 1}(${img.tag || '正脸'})`).join('，')
                : '';
            
            const tasks = [];
            for (let i = 0; i < bqAvatarCount; i++) {
                const refUrls = [];
                // 添加参考图到ref_image_urls
                if (bqAvatarReferenceImages && bqAvatarReferenceImages.length > 0) {
                    bqAvatarReferenceImages.forEach(ref => {
                        if (ref.base64) refUrls.push(ref.base64);
                    });
                }
                
                tasks.push({
                    task_id: i + 1,
                    prompt: prompt + refPriorityNote + identityTagText + refPromptText,
                    user_prompt: '形象生成 - ' + style.label,
                    ref_image_urls: refUrls,
                    style_image_urls: style.styleRefImages,
                    character_image_urls: [bqAvatarImage, ...bqAvatarIdentityImages.map(img => img.base64)],
                    character_user_image_urls: [],
                    style_user_image_urls: [],
                    style_text: '',
                    edit_image_url: null,
                    generate_count: 1
                });
            }

            const editState = {
                mode: 'avatar',
                refImage: bqAvatarImage,
                identityImages: bqAvatarIdentityImages.map(img => ({ base64: img.base64, tag: img.tag || '正脸' })),
                styleId: bqAvatarStyle,
                customPrompt: (document.getElementById('bq-avatar-custom-prompt')?.value || '').trim(),
                count: bqAvatarCount,
                modelType: bqModelByMode.avatar,
                referenceImages: bqAvatarReferenceImages.map(ref => ({ base64: ref.base64, prompt: ref.prompt }))
            };

            const thisTaskNumber = await bqReserveTaskNumber();
            const isFirstBatch = (activeGenerationBatch === null && pendingBatchQueue.length === 0);

            // 先在当前页面插入加载占位
            bqShowInlineLoading('bq-avatar-inprogress', 'bq-avatar-inprogress-grid', tasks, thisTaskNumber);

            fetch('/api/generate-emoji', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tasks,
                    batch_id: thisTaskNumber,
                    mode: 'avatar',
                    category: bqModeCategory.avatar,
                    model_type: bqModelByMode.avatar
                })
            })
            .then(async response => {
                if (!response.ok) { alert('生成请求失败'); return; }
                const newEntry = bqAddTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队', editState);
                if (typeof saveTaskRecord === 'function' && newEntry) {
                    saveTaskRecord(newEntry);
                }
                if (isFirstBatch) {
                    activeGenerationBatch = { taskNumber: thisTaskNumber, tasks };
                    currentGeneratingTaskId = 1;
                    startPolling();
                } else {
                    pendingBatchQueue.push({ taskNumber: thisTaskNumber, tasks });
                }
                renderInProgressCards();
            })
            .catch(error => { alert('请求异常：' + error.message); });
        }

        async function bqStartStickerGeneration() {
            if (!bqStickerImage) { alert('请先上传或选择形象图片'); return; }
            if (bqSelectedEmotions.length === 0) { alert('请至少选择一个表情'); return; }

            const tasks = [];
            let taskIdx = 0;
            bqSelectedEmotions.forEach(emotionId => {
                const emotion = BQ_EMOTIONS.find(e => e.id === emotionId);
                if (!emotion) return;
                taskIdx++;
                tasks.push({
                    task_id: taskIdx,
                    prompt: bqBuildStickerPrompt(emotionId),
                    user_prompt: '表情包 - ' + emotion.label,
                    ref_image_urls: [bqStickerImage],
                    style_image_urls: [],
                    character_image_urls: [],
                    character_user_image_urls: [],
                    style_user_image_urls: [],
                    style_text: '',
                    edit_image_url: null,
                    generate_count: bqStickerCount
                });
            });

            if (tasks.length === 0) { alert('没有有效的表情任务'); return; }

            const editState = {
                mode: 'sticker',
                refImage: bqStickerImage,
                selectedEmotions: [...bqSelectedEmotions],
                count: bqStickerCount,
                modelType: bqModelByMode.sticker
            };

            // 点击开始生成后，自动取消已选择表情
            bqSelectedEmotions = [];
            bqRenderEmotionGrid();

            const thisTaskNumber = await bqReserveTaskNumber();
            const isFirstBatch = (activeGenerationBatch === null && pendingBatchQueue.length === 0);

            bqShowInlineLoading('bq-sticker-inprogress', 'bq-sticker-inprogress-grid', tasks, thisTaskNumber);

            fetch('/api/generate-emoji', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tasks,
                    batch_id: thisTaskNumber,
                    mode: 'sticker',
                    category: bqModeCategory.sticker,
                    model_type: bqModelByMode.sticker
                })
            })
            .then(async response => {
                if (!response.ok) { alert('生成请求失败'); return; }
                const newEntry = bqAddTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队', editState);
                if (typeof saveTaskRecord === 'function' && newEntry) {
                    saveTaskRecord(newEntry);
                }
                if (isFirstBatch) {
                    activeGenerationBatch = { taskNumber: thisTaskNumber, tasks };
                    currentGeneratingTaskId = 1;
                    startPolling();
                } else {
                    pendingBatchQueue.push({ taskNumber: thisTaskNumber, tasks });
                }
                renderInProgressCards();
            })
            .catch(error => { alert('请求异常：' + error.message); });
        }

        async function bqStartGifGeneration() {
            if (!bqGifImage && bqGifItems.length === 0) { alert('请先上传或选择贴图图片'); return; }

            const tasks = [];
            if (bqGifItems.length > 0) {
                const validGifItems = bqGifItems.filter(item => item.image && String(item.image).trim() !== '');
                if (validGifItems.length === 0) { alert('请先为动画配置上传图片'); return; }
                validGifItems.forEach((item, idx) => {
                    tasks.push({
                        task_id: idx + 1,
                        prompt: bqBuildGifPromptByConfig(item),
                        user_prompt: `GIF动图 - 图${idx + 1}`,
                        ref_image_urls: [item.image],
                        style_image_urls: [],
                        character_image_urls: [],
                        character_user_image_urls: [],
                        style_user_image_urls: [],
                        style_text: '',
                        edit_image_url: null,
                        generate_count: 1
                    });
                });
            } else {
                const prompt = bqBuildGifPrompt();
                for (let i = 0; i < bqGifCount; i++) {
                    tasks.push({
                        task_id: i + 1,
                        prompt: prompt,
                        user_prompt: 'GIF动图',
                        ref_image_urls: [bqGifImage],
                        style_image_urls: [],
                        character_image_urls: [],
                        character_user_image_urls: [],
                        style_user_image_urls: [],
                        style_text: '',
                        edit_image_url: null,
                        generate_count: 1
                    });
                }
            }

            const editState = {
                mode: 'gif',
                refImage: tasks[0]?.ref_image_urls?.[0] || bqGifImage,
                action: bqGetGlobalGifConfig().action || '',
                animation: bqGetGlobalGifConfig().animation || '',
                loop: bqGetGlobalGifConfig().loop || '',
                effect: bqGetGlobalGifConfig().effect || '',
                format: bqGifFormat,
                count: tasks.length,
                gifItems: bqGifItems.filter(it => it.image && String(it.image).trim() !== '').map(it => ({ image: it.image, action: it.action, animation: it.animation, loop: it.loop, effect: it.effect, format: it.format })),
                modelType: bqModelByMode.gif
            };

            const thisTaskNumber = await bqReserveTaskNumber();
            const isFirstBatch = (activeGenerationBatch === null && pendingBatchQueue.length === 0);

            bqShowInlineLoading('bq-gif-inprogress', 'bq-gif-inprogress-grid', tasks, thisTaskNumber);

            fetch('/api/generate-emoji', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tasks,
                    batch_id: thisTaskNumber,
                    mode: 'gif',
                    category: bqModeCategory.gif,
                    model_type: bqModelByMode.gif
                })
            })
            .then(async response => {
                if (!response.ok) { alert('生成请求失败'); return; }
                const newEntry = bqAddTaskToList(thisTaskNumber, tasks, isFirstBatch ? '进行中' : '正在排队', editState);
                if (typeof saveTaskRecord === 'function' && newEntry) {
                    saveTaskRecord(newEntry);
                }
                if (isFirstBatch) {
                    activeGenerationBatch = { taskNumber: thisTaskNumber, tasks };
                    currentGeneratingTaskId = 1;
                    startPolling();
                } else {
                    pendingBatchQueue.push({ taskNumber: thisTaskNumber, tasks });
                }
                renderInProgressCards();
            })
            .catch(error => { alert('请求异常：' + error.message); });
        }

        let bqCurrentDetailBatchNum = null;
        // 每个模块独立跟踪自己的 batch → { gridId, containerId }
        const bqInlineMap = {};  // { batchNum: { gridId, containerId, mode, slotRefs } }
        const bqModeCategory = { avatar: '表情动态-形象', sticker: '表情动态-表情', gif: '表情动态-GIF' };

        // ─── 内联加载动画 ────────────────────────────────────────────────
        function bqShowInlineLoading(containerId, gridId, tasks, batchNum) {
            const container = document.getElementById(containerId);
            const grid = document.getElementById(gridId);
            if (!container || !grid) return;
            container.classList.remove('hidden');

            const mode = containerId.includes('avatar') ? 'avatar' : containerId.includes('sticker') ? 'sticker' : 'gif';
            const slotRefs = [];

            if (mode === 'avatar') {
                let html = '';
                tasks.forEach(task => {
                    const gc = task.generate_count || 1;
                    for (let i = 0; i < gc; i++) {
                        const slotId = `bq-inline-b${batchNum}-t${task.task_id}-${i + 1}`;
                        slotRefs.push({ taskId: task.task_id, index: i + 1, slotId });
                        html += `<div class="bq-loading-slot group" id="${slotId}">
                            <div class="bq-shimmer"></div>
                            <img src="/static/loading.gif" style="width:120px;height:50px;" class="z-10" />
                            <span class="text-[10px] text-gray-400 mt-1 z-10">生成中…</span>
                        </div>`;
                    }
                });
                grid.insertAdjacentHTML('afterbegin', html);
            } else {
                let slotsHtml = '';
                tasks.forEach(task => {
                    const gc = task.generate_count || 1;
                    for (let i = 0; i < gc; i++) {
                        const slotId = `bq-inline-b${batchNum}-t${task.task_id}-${i + 1}`;
                        slotRefs.push({ taskId: task.task_id, index: i + 1, slotId });
                        slotsHtml += `<div class="aspect-square bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-center relative overflow-hidden group" id="${slotId}">
                            <div class="flex flex-col items-center justify-center text-gray-400">
                                <img src="/static/loading.gif" style="width:120px;height:50px;" />
                                <span class="text-xs">生成中</span>
                            </div>
                        </div>`;
                    }
                });

                const taskCard = `<div class="bg-white rounded-lg border border-gray-200 p-4" id="bq-task-card-${batchNum}">
                    <div class="flex items-center justify-between mb-3 pb-3 border-b border-gray-100">
                        <span class="text-sm font-bold text-gray-800">任务${String(batchNum).padStart(2, '0')}</span>
                        <div class="flex items-center gap-2">
                            ${mode === 'sticker' ? `<button type="button" onclick="bqSendInlineBatchToGif(${batchNum})" class="text-xs px-2 py-1 rounded-md bg-green-50 border border-green-200 text-green-700 hover:bg-green-100 whitespace-nowrap">一键转GIF</button>` : ''}
                            <span class="text-xs text-gray-400" id="bq-task-status-${batchNum}">生成中</span>
                        </div>
                    </div>
                    <div class="max-h-[220px] overflow-y-auto pr-1" style="scrollbar-width: thin;">
                        <div class="grid gap-2" style="grid-template-columns: repeat(5, minmax(0, 1fr))">
                            ${slotsHtml}
                        </div>
                    </div>
                </div>`;
                grid.insertAdjacentHTML('afterbegin', taskCard);
            }

            bqInlineMap[batchNum] = { containerId, gridId, mode, slotRefs };
            container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        function bqUpdateInlineSlots(results, batchNum) {
            if (!bqInlineMap[batchNum]) { console.warn('[bq-inline] batchNum', batchNum, '不在 bqInlineMap 中'); return; }
            const info = bqInlineMap[batchNum];

            results.forEach(result => {
                const urls = result.result_urls || [];
                urls.forEach((imgUrl, i) => {
                    const ref = info.slotRefs.find(item => item.taskId === result.task_id && item.index === i + 1);
                    const slot = ref ? document.getElementById(ref.slotId) : null;
                    if (!slot) return;

                    slot.dataset.done = 'true';
                    if (!imgUrl || imgUrl === 'failed' || imgUrl === '') {
                        if (info.mode === 'avatar') slot.classList.add('done');
                        slot.innerHTML = '<span class="text-xs text-red-400">生成失败</span>';
                    } else {
                        if (info.mode === 'avatar') {
                            slot.classList.add('done');
                            slot.innerHTML = `
                                <img src="${imgUrl}" class="w-full h-full object-contain cursor-pointer bq-preview-img">
                                <div class="bq-result-actions">
                                    <button class="bq-action-reedit px-3 py-1.5 bg-white/95 rounded-lg text-sm text-purple-600 hover:bg-white shadow font-medium">重新编辑</button>
                                    <button class="bq-action-sticker px-3 py-1.5 bg-white/95 rounded-lg text-sm text-blue-600 hover:bg-white shadow font-medium">发送到表情包</button>
                                    <button class="bq-action-gif px-3 py-1.5 bg-white/95 rounded-lg text-sm text-green-600 hover:bg-white shadow font-medium">发送到GIF</button>
                                </div>
                                <div class="absolute bottom-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                                    <button class="bq-action-detail bg-black/70 hover:bg-black text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px]" title="细节修改"><i class="fa-solid fa-pen-to-square"></i></button>
                                    <a href="${imgUrl}" download="bq_${result.task_id}_${i + 1}.png" onclick="event.stopPropagation()" class="bg-black/70 hover:bg-black text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px]" title="下载"><i class="fa-solid fa-download"></i></a>
                                </div>`;
                            const img = slot.querySelector('.bq-preview-img');
                            if (img) img.addEventListener('click', () => showImagePreview(imgUrl));
                            const reeditBtn = slot.querySelector('.bq-action-reedit');
                            if (reeditBtn) reeditBtn.addEventListener('click', (e) => { e.stopPropagation(); bqReEditFromProgress(imgUrl, batchNum); });
                            const stickerBtn = slot.querySelector('.bq-action-sticker');
                            if (stickerBtn) stickerBtn.addEventListener('click', (e) => { e.stopPropagation(); bqSendToSticker(imgUrl); });
                            const gifBtn = slot.querySelector('.bq-action-gif');
                            if (gifBtn) gifBtn.addEventListener('click', (e) => { e.stopPropagation(); bqSendToGif(imgUrl); });
                            const detailBtn = slot.querySelector('.bq-action-detail');
                            if (detailBtn) detailBtn.addEventListener('click', (e) => { e.stopPropagation(); bqOpenDetailEditModal(batchNum, result.task_id, i + 1); });
                        } else {
                            slot.innerHTML = `
                                <img src="${imgUrl}" class="w-full h-full object-contain cursor-pointer bq-preview-img">
                                ${info.mode === 'sticker' ? `
                                <div class="bq-result-actions">
                                    <button class="bq-action-gif px-3 py-1.5 bg-white/95 rounded-lg text-sm text-green-600 hover:bg-white shadow font-medium">发送到GIF</button>
                                </div>` : ''}
                                <div class="absolute bottom-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                                    <button onclick="event.stopPropagation();bqOpenDetailEditModal(${batchNum}, ${result.task_id}, ${i + 1})" class="bg-black/70 hover:bg-black text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px]" title="细节修改"><i class="fa-solid fa-pen-to-square"></i></button>
                                    <a href="${imgUrl}" download="img_${batchNum}_${i + 1}.png" onclick="event.stopPropagation()" class="bg-black/70 hover:bg-black text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px]" title="下载"><i class="fa-solid fa-download"></i></a>
                                </div>`;
                            const img = slot.querySelector('.bq-preview-img');
                            if (img) img.addEventListener('click', () => showImagePreview(imgUrl));
                            if (info.mode === 'sticker') {
                                const gifBtn = slot.querySelector('.bq-action-gif');
                                if (gifBtn) gifBtn.addEventListener('click', (e) => { e.stopPropagation(); bqSendToGif(imgUrl); });
                            }
                        }
                    }
                });
            });

            if (info.mode !== 'avatar') {
                const finishedCount = info.slotRefs.filter(ref => {
                    const slot = document.getElementById(ref.slotId);
                    return slot && slot.dataset.done === 'true';
                }).length;
                const status = document.getElementById(`bq-task-status-${batchNum}`);
                if (status) {
                    status.textContent = finishedCount >= info.slotRefs.length ? '已完成' : `已生成 ${finishedCount}/${info.slotRefs.length}`;
                }
            }
        }

        function bqGetBatchModeInfo(entry) {
            const mode = entry?.editState?.mode || (entry?.tasks?.[0]?.user_prompt || '');
            if (mode === 'avatar' || String(mode).startsWith('形象生成')) {
                return { label: '形象生成', badgeClass: 'bg-blue-50 text-blue-600 border-blue-200' };
            }
            if (mode === 'sticker' || String(mode).startsWith('表情包')) {
                return { label: '表情包生成', badgeClass: 'bg-emerald-50 text-emerald-600 border-emerald-200' };
            }
            return { label: 'GIF 动图生成', badgeClass: 'bg-amber-50 text-amber-600 border-amber-200' };
        }

        function bqGetBatchStatusInfo(entry) {
            const status = entry?.status || '正在排队';
            if (status === '已完成') {
                return { label: '已完成', badgeClass: 'bg-green-50 text-green-600 border-green-200' };
            }
            if (status === '进行中') {
                return { label: '进行中', badgeClass: 'bg-blue-50 text-blue-600 border-blue-200' };
            }
            return { label: '正在排队', badgeClass: 'bg-gray-50 text-gray-500 border-gray-200' };
        }

        function bqGetModeFromEntry(entry) {
            const mode = entry?.editState?.mode || (entry?.tasks?.[0]?.user_prompt || '');
            if (mode === 'avatar' || String(mode).startsWith('形象生成')) return 'avatar';
            if (mode === 'sticker' || String(mode).startsWith('表情包')) return 'sticker';
            return 'gif';
        }

        function bqGetRecentTasksForMode(mode, limit = 3) {
            return allTasks
                .filter(entry => entry.category?.startsWith('表情动态') && bqGetModeFromEntry(entry) === mode)
                .sort((a, b) => (b.taskNumber || 0) - (a.taskNumber || 0))
                .slice(0, limit);
        }

        function bqBuildFullTaskCard(entry, mode) {
            const statusInfo = bqGetBatchStatusInfo(entry);
            const tasks = entry.tasks || [];
            const snapshots = entry.resultSnapshots || [];

            const gridHtml = tasks.map((task, idx) => {
                const taskId = task.task_id;
                const generateCount = task.generate_count || 1;
                const promptLabel = task.user_prompt || '未填写需求描述';
                const snapshot = snapshots ? snapshots.find(r => r.task_id === taskId) : null;

                const slotsHtml = Array.from({length: generateCount}, (_, i) => {
                    const slotIdx = i + 1;
                    const snapUrl = snapshot && snapshot.result_urls && snapshot.result_urls[i];
                    const hasFinal = snapUrl && snapUrl !== 'failed' && snapUrl !== '';
                    return `<div class="aspect-square bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-center relative overflow-hidden group">
                        ${!hasFinal ? `<div class="flex flex-col items-center justify-center text-gray-400"><img src="/static/loading.gif" style="width:120px;height:50px;" /><span class="text-xs">生成中</span></div>` : ''}
                        <img src="${hasFinal ? snapUrl : ''}" class="w-full h-full object-contain ${hasFinal ? 'opacity-100 cursor-pointer' : 'opacity-0'}" onclick="if(this.src) showImagePreview(this.src)">
                        ${hasFinal ? `<div class="absolute bottom-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                            <a href="${snapUrl}" download="img_${taskId}_${slotIdx}.png" onclick="event.stopPropagation()" class="bg-black/70 hover:bg-black text-white rounded-full w-6 h-6 flex items-center justify-center text-xs" title="下载"><i class="fa-solid fa-download"></i></a>
                        </div>` : ''}
                    </div>`;
                }).join('');

                return `<div class="bg-white/50 rounded-lg border border-gray-150 p-4">
                    <div class="flex items-center justify-between mb-3">
                        <div class="text-sm font-bold text-gray-800">需求${taskId}</div>
                        <span class="text-xs text-gray-500">${promptLabel}</span>
                    </div>
                    <div class="grid gap-2" style="grid-template-columns: repeat(5, 1fr)">
                        ${slotsHtml}
                    </div>
                </div>`;
            }).join('');

            return `<div class="bg-white rounded-lg border border-gray-200 p-5 hover:shadow-md transition">
                <div class="flex items-center justify-between mb-4">
                    <div class="flex items-center gap-2">
                        <span class="text-sm font-bold text-gray-800">任务${String(entry.taskNumber).padStart(2, '0')}</span>
                        <span class="text-xs px-2 py-0.5 rounded-full border ${statusInfo.badgeClass}">${statusInfo.label}</span>
                    </div>
                    <span class="text-xs text-gray-400">${entry.createdAt || ''}</span>
                </div>
                <div class="mb-3">
                    <div class="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div class="h-full ${entry.status === '已完成' ? 'bg-green-500' : 'bg-blue-500'} transition-all" style="width:${entry.progressPct || 0}%"></div>
                    </div>
                </div>
                <div class="flex flex-col gap-3">${gridHtml}</div>
            </div>`;
        }

        function bqUpdateModeTaskList(mode) {
            // 不再在配置面板下方显示任务列表，结果卡片直接在生成结果区显示
            return;
        }

        function bqBuildTaskCardsHtml(tasks, snapshots, batchNum) {
            if (!tasks || tasks.length === 0) {
                return '<div class="bg-gray-50 rounded-xl border border-dashed border-gray-200 p-8 text-center text-gray-400 text-sm">暂无生成内容</div>';
            }

            const batchEntry = allTasks.find(e => e.taskNumber === batchNum);
            const batchMode = bqGetModeFromEntry(batchEntry);

            return [...tasks].sort((a, b) => (a.task_id || 0) - (b.task_id || 0)).map((task, idx) => {
                const taskId = task.task_id;
                const generateCount = task.generate_count || 1;
                const promptLabel = task.user_prompt || '未填写需求描述';
                const editState = batchEntry?.editState || {};
                const isDetailEditBatch = !!(editState.isDetailEdit || editState.detailModifyNote);
                const detailIdx = Number(editState.detailEditIndex || 0);
                const titleText = isDetailEditBatch
                    ? (detailIdx > 1 ? `细节修改${detailIdx}` : '细节修改')
                    : `需求${taskId}`;
                const refs = task.ref_image_urls || [];
                const snapshot = snapshots ? snapshots.find(r => r.task_id === taskId) : null;
                const isFirst = idx === 0;
                const gridCols = generateCount === 1 ? 'grid-cols-1 max-w-xs' : generateCount === 2 ? 'grid-cols-2' : 'grid-cols-4';

                const slotsHtml = Array.from({length: generateCount}, (_, i) => {
                    const slotIdx = i + 1;
                    const slotId = `bq-res-img-b${batchNum}-task-${taskId}-${slotIdx}`;
                    const snapUrl = snapshot && snapshot.result_urls && snapshot.result_urls[i];
                    const hasFinal = snapUrl && snapUrl !== 'failed' && snapUrl !== '';
                    const isFailed = snapUrl === 'failed' || snapUrl === '';
                    const isGenerating = isFirst && !snapshot;
                    let statusText;
                    if (hasFinal) { statusText = ''; }
                    else if (isFailed) { statusText = '生成失败'; }
                    else if (snapshot) { statusText = (i < (snapshot.result_urls || []).length) ? '生成失败' : '未生成'; }
                    else if (isGenerating) { statusText = '正在生成'; }
                    else { statusText = '正在排队'; }
                    return `
                    <div class="aspect-square bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-center relative overflow-hidden group" id="${slotId}">
                        <div class="bq-img-loader absolute inset-0 flex flex-col items-center justify-center text-gray-400 bg-gray-50 z-10 transition-opacity" style="${hasFinal ? 'display:none' : ''}">
                            ${isGenerating && !snapshot ? '<img src="/static/loading.gif" style="width:120px;height:50px;" />' : ''}
                            <span class="text-xs">${statusText}</span>
                        </div>
                        <img src="${hasFinal ? snapUrl : ''}" class="w-full h-full object-contain ${hasFinal ? 'opacity-100' : 'opacity-0'} transition-opacity duration-500 cursor-pointer" onclick="if(this.src)showImagePreview(this.src)">
                        <div class="absolute bottom-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                            <a href="${hasFinal ? snapUrl : '#'}" download="bq_${taskId}_${slotIdx}.png" onclick="event.stopPropagation()" class="bg-black/70 hover:bg-black text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="下载"><i class="fa-solid fa-download"></i></a>
                            ${hasFinal ? `<button onclick="event.stopPropagation();bqOpenDetailEditModal(${batchNum}, ${taskId}, ${slotIdx})" class="bg-amber-500/80 hover:bg-amber-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm" title="细节修改"><i class="fa-solid fa-pen-to-square"></i></button>` : ''}
                        </div>
                    </div>`;
                }).join('');

                return `
                <div class="bg-white/70 rounded-xl border border-gray-100 p-5" id="bq-task-card-${batchNum}-${taskId}" data-task-id="${taskId}">
                    <div class="flex gap-6">
                        <div class="shrink-0 w-36">
                            <div class="flex items-start justify-between gap-2 mb-2">
                                <div class="flex items-center gap-2 flex-wrap"><div class="text-sm font-bold text-gray-700">${titleText}</div><button onclick="event.stopPropagation();bqOpenReEditTask(${batchNum}, ${taskId})" class="text-xs px-2 py-1 rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100">重新编辑</button></div>
                                ${batchMode === 'sticker' ? `<button onclick="event.stopPropagation();bqSendStickerTaskToGif(${batchNum}, ${taskId})" class="text-xs px-2 py-1 rounded-md bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 whitespace-nowrap">一键发送到GIF</button>` : ''}
                            </div>
                            <p class="text-xs text-gray-500 mb-3 leading-relaxed">${promptLabel}</p>
                            ${refs.length > 0 ? `<div class="text-[10px] text-gray-400 mb-1">参考图：</div><div class="flex gap-1 flex-wrap">${refs.slice(0,2).map(u => `<img src="${u}" class="w-10 h-10 object-cover rounded border border-gray-200">`).join('')}</div>` : ''}
                        </div>
                        <div class="flex-1">
                            <div class="grid ${gridCols} gap-3">
                                ${slotsHtml}
                            </div>
                        </div>
                    </div>
                </div>`;
            }).join('');
        }

        function bqRenderBatchProgressCard(entry, isSelected) {
            const modeInfo = bqGetBatchModeInfo(entry);
            const statusInfo = bqGetBatchStatusInfo(entry);
            const progressPct = entry.status === '已完成' ? 100 : (entry.progressPct || 0);
            const totalNeeds = entry.tasks?.length || 0;
            const completedNeeds = (entry.resultSnapshots || []).filter(r => {
                const task = (entry.tasks || []).find(t => t.task_id === r.task_id);
                const gc = task?.generate_count || 1;
                return (r.result_urls || []).slice(0, gc).every(u => u && u !== 'failed' && u !== '');
            }).length;

            return `
            <section id="bq-progress-batch-${entry.taskNumber}" class="bg-white rounded-2xl border ${isSelected ? 'border-blue-300 shadow-md ring-2 ring-blue-100' : 'border-gray-200 shadow-sm'} p-6 transition">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div class="flex items-center gap-3 flex-wrap">
                        <h3 class="text-lg font-bold text-gray-800">任务 ${String(entry.taskNumber).padStart(2, '0')}</h3>
                        <span class="text-xs px-3 py-1 rounded-full border ${modeInfo.badgeClass}">${modeInfo.label}</span>
                        <span class="text-xs px-3 py-1 rounded-full border ${statusInfo.badgeClass}">${statusInfo.label}</span>
                        <span class="text-xs text-gray-400">${entry.createdAt || ''}</span>
                    </div>
                    <button onclick="bqOpenProgressView(${entry.taskNumber})" class="text-sm text-blue-500 hover:text-blue-600 font-medium">定位此任务</button>
                </div>
                <div class="mb-5">
                    <div class="flex items-center justify-between text-xs text-gray-500 mb-2">
                        <span>任务进度</span>
                        <span>${progressPct}% (${completedNeeds}/${totalNeeds})</span>
                    </div>
                    <div class="h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div class="h-full ${entry.status === '已完成' ? 'bg-green-500' : 'bg-blue-500'} transition-all" style="width:${progressPct}%"></div>
                    </div>
                </div>
                <div class="flex flex-col gap-4">
                    ${bqBuildTaskCardsHtml(entry.tasks || [], entry.resultSnapshots || [], entry.taskNumber)}
                </div>
            </section>`;
        }

        function bqRenderProgressList(selectedTaskNumber) {
            const container = document.getElementById('bq-prog-container');
            if (!container) return;
            // 任务进度页只显示从总任务点击进来的那个任务
            const entries = allTasks
                .filter(entry => entry.category?.startsWith('表情动态') && entry.taskNumber === selectedTaskNumber);

            if (entries.length === 0) {
                container.innerHTML = '<div class="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400 text-sm">暂无任务</div>';
                return;
            }

            container.innerHTML = entries.map(entry => bqRenderBatchProgressCard(entry, true)).join('');
        }

        function bqScrollToBatchCard(taskNumber) {
            const card = document.getElementById(`bq-progress-batch-${taskNumber}`);
            if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        function bqInlineAllComplete(batchNum) {
            const info = bqInlineMap[batchNum];
            if (!info) return;
            info.slotRefs.forEach(ref => {
                const slot = document.getElementById(ref.slotId);
                if (slot && slot.dataset.done !== 'true') {
                    slot.dataset.done = 'true';
                    if (info.mode === 'avatar') slot.classList.add('done');
                    slot.innerHTML = '<span class="text-xs text-red-400">生成失败</span>';
                }
            });
            if (info.mode !== 'avatar') {
                const status = document.getElementById(`bq-task-status-${batchNum}`);
                if (status) status.textContent = '已完成';
            }
        }

        // ─── 进度页 ─────────────────────────────────────────────────────
        function bqOpenProgressView(taskNumber) {
            bqCurrentDetailBatchNum = taskNumber;
            const entry = allTasks.find(e => e.taskNumber === taskNumber);
            const numEl = document.getElementById('bq-task-num-display');
            if (numEl) numEl.innerText = String(taskNumber).padStart(2, '0');
            const bar = document.getElementById('bq-prog-bar');
            const text = document.getElementById('bq-prog-text');
            if (entry && entry.status === '已完成') {
                if (bar) { bar.style.width = '100%'; bar.classList.remove('bg-blue-500'); bar.classList.add('bg-green-500'); }
                if (text) { text.innerText = '生成完成！'; text.classList.remove('text-blue-500'); text.classList.add('text-green-500'); }
            } else {
                const pct = (entry && entry.progressPct) || 0;
                if (bar) { bar.style.width = pct + '%'; bar.classList.remove('bg-green-500'); bar.classList.add('bg-blue-500'); }
                if (text) { text.innerText = pct + '%'; text.classList.remove('text-green-500'); text.classList.add('text-blue-500'); }
            }
            bqRenderProgressList(taskNumber);
            showView('view-bq-progress');
            isOnTaskOrProgressView = true;
            requestAnimationFrame(() => bqScrollToBatchCard(taskNumber));
        }

        function bqRenderProgressCards(tasks, snapshots, batchNum) {
            const entry = allTasks.find(e => e.taskNumber === batchNum);
            if (!entry) return;
            entry.tasks = tasks || [];
            entry.resultSnapshots = snapshots || [];
            bqRenderProgressList(bqCurrentDetailBatchNum || batchNum);
        }

        function bqUpdateProgressUI(completed, total, progress) {
            const bar = document.getElementById('bq-prog-bar');
            const text = document.getElementById('bq-prog-text');
            if (bar) bar.style.width = progress + '%';
            if (text) text.innerText = progress + '% (' + completed + '/' + total + ')';
            const stats = document.getElementById('bq-batch-stats');
            if (stats) stats.innerText = `已完成 ${completed} / ${total} 个需求`;
        }

        function bqUpdateImagesInView(results, batchNum) {
            results.forEach(result => {
                const taskId = result.task_id;
                const urls = result.result_urls || [];
                urls.forEach((imgUrl, i) => {
                    const slotId = `bq-res-img-b${batchNum}-task-${taskId}-${i + 1}`;
                    const slot = document.getElementById(slotId);
                    if (!slot) return;
                    const loader = slot.querySelector('.bq-img-loader');
                    const img = slot.querySelector('img');
                    if (!imgUrl || imgUrl === 'failed' || imgUrl === '') {
                        if (loader) { const s = loader.querySelector('span'); if (s) { s.innerText = '生成失败'; s.className = 'text-xs text-red-400'; } }
                    } else {
                        if (img) { img.src = imgUrl; img.classList.add('opacity-100'); img.onclick = () => showImagePreview(imgUrl); }
                        if (loader) { loader.style.opacity = '0'; setTimeout(() => loader.style.display = 'none', 300); }
                        // 更新下载链接
                        const downloadLink = slot.querySelector('a[download]');
                        if (downloadLink) downloadLink.href = imgUrl;
                        // 更新修改按钮
                        const modBtn = slot.querySelector('button[title="修改"]');
                        if (modBtn) modBtn.onclick = (e) => { e.stopPropagation(); bqOpenReEditTask(batchNum, taskId); };
                        // 更新跳转编辑按钮
                        const editBtn = slot.querySelector('button[title="跳转编辑"]');
                        if (editBtn) editBtn.onclick = (e) => { e.stopPropagation(); bqReEditFromProgress(imgUrl, batchNum); };
                    }
                });
            });
        }

        function bqOnAllComplete(batchNum) {
            const bar = document.getElementById('bq-prog-bar');
            const text = document.getElementById('bq-prog-text');
            if (bar) { bar.style.width = '100%'; bar.classList.remove('bg-blue-500'); bar.classList.add('bg-green-500'); }
            if (text) { text.innerText = '生成完成！'; text.classList.remove('text-blue-500'); text.classList.add('text-green-500'); }
            document.querySelectorAll('.bq-img-loader').forEach(loader => {
                loader.style.opacity = '0';
                setTimeout(() => loader.style.display = 'none', 500);
            });
        }

        function bqBatchDownload() {
            // 优先下载进度页的图片
            const progImgs = document.querySelectorAll('#bq-prog-container img[src]:not([src=""])');
            if (progImgs.length > 0) {
                progImgs.forEach((img, i) => {
                    if (!img.src || img.src === window.location.href) return;
                    const a = document.createElement('a');
                    a.href = img.src; a.download = `bq_${i+1}.png`;
                    document.body.appendChild(a); a.click(); document.body.removeChild(a);
                });
                return;
            }
            // 否则下载当前活跃模块的内联结果图片
            const gridMap = { avatar: 'bq-avatar-inprogress-grid', sticker: 'bq-sticker-inprogress-grid', gif: 'bq-gif-inprogress-grid' };
            const activeGrid = document.getElementById(gridMap[bqActiveTab] || gridMap.avatar);
            if (activeGrid) {
                activeGrid.querySelectorAll('img[src]:not([src=""])').forEach((img, i) => {
                    if (!img.src || img.src === window.location.href) return;
                    const a = document.createElement('a');
                    a.href = img.src; a.download = `bq_${bqActiveTab}_${i+1}.png`;
                    document.body.appendChild(a); a.click(); document.body.removeChild(a);
                });
            }
        }

        // ===== 表情动态模块 END =====

// ─── 轮询钩子：由 pages.js pollStatus 调用 ──────────────────────────────────
window.bqHandlePollUpdate = function({ batchNum, total, completed, results, progress, taskEntry }) {
    if (!taskEntry || !(taskEntry.category || '').startsWith('表情动态')) return;

    // 更新进度页（如果当前正在查看该批次）
    if (bqCurrentDetailBatchNum === batchNum) {
        bqUpdateProgressUI(completed, total, progress);
        bqUpdateImagesInView(results, batchNum);
        const entry = allTasks.find(e => e.taskNumber === batchNum);
        if (entry) {
            entry.resultSnapshots = results;
            bqRenderProgressList(batchNum);
        }
    }

    // 更新内联加载格（使用内联格自身的 bqUpdateInlineSlots）
    const biaoqingView = document.getElementById('view-biaoqing');
    if (biaoqingView && !biaoqingView.classList.contains('hidden') && bqInlineMap[batchNum]) {
        bqUpdateInlineSlots(results, batchNum);
    }
};

window.bqHandlePollComplete = function({ batchNum, results, taskEntry }) {
    if (!taskEntry || !(taskEntry.category || '').startsWith('表情动态')) return;

    // 完成进度页 UI
    if (bqCurrentDetailBatchNum === batchNum) {
        bqOnAllComplete(batchNum);
        const entry = allTasks.find(e => e.taskNumber === batchNum);
        if (entry) {
            entry.resultSnapshots = results;
            entry.status = '已完成';
            bqRenderProgressList(batchNum);
        }
    }

    // 内联格完成态
    const biaoqingView = document.getElementById('view-biaoqing');
    if (biaoqingView && !biaoqingView.classList.contains('hidden') && bqInlineMap[batchNum]) {
        bqUpdateInlineSlots(results, batchNum);
        bqInlineAllComplete(batchNum);
    }
};

