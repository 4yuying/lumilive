export const languages = { 'zh-Hant': '繁體中文', ja: '日本語', en: 'English', ko: '한국어' }
export type Locale = keyof typeof languages
const key = 'lumilive.language'
const valid = (value: string | null): value is Locale => value !== null && Object.hasOwn(languages, value)

let current: Locale = 'zh-Hant'
let chosen = false
try {
  const saved = localStorage.getItem(key)
  if (valid(saved)) {
    chosen = true
    current = saved
  }
} catch {
  /* Storage is optional. */
}

export function locale() {
  return current
}

export function setLocale(value: string) {
  if (!valid(value)) return
  chosen = true
  current = value
  try {
    localStorage.setItem(key, current)
  } catch {
    /* Keep the session choice. */
  }
}

export async function detectLocale() {
  if (chosen || !import.meta.env.PROD) return
  const request = new AbortController()
  const timeout = window.setTimeout(() => request.abort(), 900)
  try {
    const response = await fetch('/api/locale', { signal: request.signal })
    if (response.ok) {
      const result = await response.json()
      if (typeof result?.locale === 'string' && valid(result.locale)) {
        current = result.locale
        return
      }
    }
  } catch {
    // Location is optional. Continue with the browser language.
  } finally {
    clearTimeout(timeout)
  }
  for (const language of navigator.languages) {
    const base = language.toLowerCase().split('-')[0]
    const candidate = base === 'zh' ? 'zh-Hant' : base
    if (valid(candidate)) {
      current = candidate
      break
    }
  }
}

// Traditional Chinese is the source copy. Each row contains Japanese, English and Korean.
const translations = new Map<string, [string, string, string]>(
  Object.entries<[string, string, string]>({
    'LumiLive · 虛擬演唱會場館': [
      'LumiLive · バーチャルライブ会場',
      'LumiLive · Virtual Concert Venue',
      'LumiLive · 가상 콘서트장',
    ],
    '可拖曳變換視角的 3D 演唱會觀眾席': [
      'ドラッグで視点を動かせる3Dライブ会場',
      '3D concert venue. Drag to look around.',
      '드래그로 시점을 바꿀 수 있는 3D 공연장',
    ],
    觀眾名單: ['観客リスト', 'Audience list', '관객 목록'],
    開演前提醒: ['開演前の影アナ', 'Before the show', '공연 전 안내'],
    略過: ['スキップ', 'Skip', '건너뛰기'],
    '按住「揮螢光棒」就能連續揮棒。': [
      '「ペンライト」を長押しすると、続けて振れます。',
      'Hold Wave to keep waving your penlight.',
      '「응원봉」을 길게 누르면 계속 흔들 수 있어요.',
    ],
    '請友善應援，尊重每一位觀眾。': [
      '周りの人を思いやりながら応援しましょう。',
      'Be kind to other fans as you cheer.',
      '다른 관객을 배려하며 함께 응원해요.',
    ],
    'LumiLive 是虛擬演唱會場館。': [
      'LumiLive はバーチャルライブ会場です。',
      'LumiLive is a virtual concert venue.',
      'LumiLive는 가상 콘서트장이에요.',
    ],
    播放: ['再生', 'Play', '재생'],
    暫停: ['一時停止', 'Pause', '일시 정지'],
    重新播放: ['もう一度再生', 'Replay', '다시 재생'],
    '倒退 10 秒': ['10 秒戻る', 'Back 10 seconds', '10초 뒤로'],
    '快轉 10 秒': ['10 秒進む', 'Forward 10 seconds', '10초 앞으로'],
    播放進度: ['再生位置', 'Playback position', '재생 위치'],
    用時間軸加歌: ['タイムスタンプで追加', 'Add by timestamp', '타임스탬프로 추가'],
    套用內建分段: ['登録済みの曲を使う', 'Use built-in chapters', '기본 챕터 사용'],
    '從 YouTube 尋找分段': ['YouTube で曲を探す', 'Find on YouTube', 'YouTube에서 찾기'],
    '貼上說明或留言，每行一個時間和曲名。時間從影片開頭算起，取代上方的單曲設定。': [
      '概要欄やコメントから、1 行に時刻と曲名を 1 組ずつ貼り付けます。動画の先頭からの時刻を使い、上の 1 曲分の設定を置き換えます。',
      'Paste one timestamp and song per line from a description or comment. Times start at video zero and replace the single track above.',
      '설명이나 댓글에서 한 줄에 시간과 곡명 한 쌍씩 붙여 넣으세요. 시간은 영상 시작 기준이며 위의 단일 곡 설정을 대체합니다.',
    ],
    時間軸: ['タイムスタンプ', 'Timestamps', '타임스탬프'],
    全選: ['すべて選択', 'Select all', '전체 선택'],
    取消全選: ['すべて解除', 'Deselect all', '전체 해제'],
    '已選 {0} / {1}': ['{0} / {1} 曲を選択', '{0} of {1} selected', '{0} / {1} 선택'],
    '請確認時間格式和曲名，每次最多 100 段。': [
      '時刻と曲名を確認してください。一度に100曲までです。',
      'Check times and titles. Add up to 100 at a time.',
      '시간과 곡명을 확인하세요. 한 번에 100곡까지 가능합니다.',
    ],
    '正在尋找分段…': ['曲を検索中…', 'Finding chapters…', '챕터 찾는 중…'],
    原留言: ['元のコメント', 'Original comment', '원본 댓글'],
    影片說明: ['概要欄', 'Video description', '동영상 설명'],
    '未取得分段，請貼上時間軸。': [
      '曲が見つかりません。時刻を貼り付けてください。',
      'Couldn’t find chapters. Paste timestamps here.',
      '챕터를 찾지 못했어요. 타임스탬프를 붙여 넣으세요.',
    ],
    '請至少勾選一個有效段落。': [
      '1 曲以上選んでください。',
      'Select at least one valid chapter.',
      '유효한 챕터를 하나 이상 선택하세요.',
    ],
    分段播放: ['チャプター', 'Chapters', '챕터'],
    連續播放: ['連続再生', 'Play next automatically', '다음 영상 자동 재생'],
    '請再按一次左下角的播放鍵。': [
      '左下の再生ボタンをもう一度押してください。',
      'Press play again at the bottom left.',
      '왼쪽 아래 재생 버튼을 다시 눌러 주세요.',
    ],
    重試播放: ['再生を再試行', 'Retry playback', '다시 시도'],
    播放中斷: ['再生が中断されました', 'Playback stopped', '재생 중단'],
    嵌入受限: ['埋め込み制限', 'Embed restricted', '외부 재생 제한'],
    無法播放: ['再生できません', 'Unavailable', '재생 불가'],
    跳到下一支影片: ['次の動画に進む', 'Skip to next video', '다음 영상으로 건너뛰기'],
    從頭播: ['最初から', 'Start over', '처음부터'],
    從影片開頭播放: ['動画の最初から再生', 'Play from the beginning of the video', '영상 처음부터 재생'],
    '指定時間無法播放，改從影片開頭播放。': [
      '指定した位置から再生できないため、動画の最初から再生します。',
      'Couldn’t play from the selected time. Starting from the beginning.',
      '지정한 시간부터 재생할 수 없어 영상 처음부터 재생합니다.',
    ],
    '播放中斷，請重試或點 YouTube 接著看。': [
      '再生が中断されました。再試行するか、YouTube で続きをご覧ください。',
      'Playback stopped. Retry or select YouTube to keep watching.',
      '재생이 중단됐어요. 다시 시도하거나 YouTube에서 이어 보세요.',
    ],
    收起影片控制列: ['動画の操作バーを隠す', 'Hide video controls', '영상 컨트롤 숨기기'],
    '收起控制列時會嘗試關閉 CC。要選畫質或字幕，請顯示控制列並使用 YouTube 的設定。': [
      '操作バーを隠すと字幕をオフにします。画質や字幕は操作バーを表示して YouTube の設定で選べます。',
      'We try to turn off CC when controls are hidden. Show controls to choose quality or captions in YouTube settings.',
      '컨트롤을 숨기면 자막 끄기를 시도해요. 화질과 자막은 컨트롤을 표시한 뒤 YouTube 설정에서 선택하세요.',
    ],
    '在左下角操作，或按 J、K、L 倒退、播放或暫停、快轉。切換時會重載影片。直接碰觸影片仍可能顯示 YouTube 介面。':
      [
        '左下のボタンか J・K・L で巻き戻し、再生・一時停止、早送りします。設定変更時に再読み込みします。動画に触れると YouTube の表示が出ることがあります。',
        'Use the bottom left controls or J, K and L to rewind, play or pause, and skip ahead. Switching reloads the video. Touching it may still show YouTube controls.',
        '왼쪽 아래 버튼이나 J, K, L로 되감기, 재생 또는 일시 정지, 빨리 감기를 할 수 있어요. 설정을 바꾸면 영상을 다시 불러와요. 영상을 터치하면 YouTube 화면이 표시될 수 있어요.',
      ],
    節拍: ['リズム', 'Beat', '박자'],
    螢光棒顏色與節拍: ['ペンライトの色とリズム', 'Penlight color and beat', '응원봉 색상과 박자'],
    應援色波浪: ['推し色ウェーブ', 'Penlight color wave', '응원봉 색상 웨이브'],
    我的螢光棒: ['自分のペンライト', 'My penlight', '내 응원봉'],
    跟隨全場: ['会場に合わせる', 'Match crowd', '관객석과 맞추기'],
    '長按「換色」左右滑，全場一起換色。': [
      '「色替え」を長押しして左右にスライドすると、会場全体の色が変わります。',
      'Hold Color and slide left or right to change all penlights.',
      '색상 버튼을 길게 누른 채 좌우로 밀면 공연장 전체의 응원봉 색이 바뀌어요.',
    ],
    自動換色: ['自動で色替え', 'Auto color', '자동 색상 변경'],
    '手選顏色會保留到下次自動換色。': [
      '選んだ色は次の自動切り替えまで続きます。',
      'Your color lasts until the next automatic change.',
      '직접 고른 색은 다음 자동 변경까지 유지돼요.',
    ],
    '重拍時一起抬手。沉靜模式每兩拍換邊。': [
      '強いビートでペンライトが上がります。静かなモードでは2拍ごとに向きが変わります。',
      'Penlights rise on strong beats. In quiet mode they switch direction every two beats.',
      '강박에 응원봉을 들어요. 차분한 모드에서는 두 박자마다 방향을 바꿔요.',
    ],
    長按可連續應援: ['長押しで連続応援', 'Hold to keep cheering', '길게 눌러 계속 응원하기'],
    直播聊天室: ['ライブチャット', 'Live chat', '실시간 채팅'],
    開啟聊天室: ['チャットを開く', 'Open chat', '채팅 열기'],
    收合聊天室: ['チャットを閉じる', 'Collapse chat', '채팅 닫기'],
    '前往 YouTube 聊天室': ['YouTube でチャットを開く', 'Open chat on YouTube', 'YouTube에서 채팅 열기'],
    '在前排看留言，用自己的 YouTube 頻道公開發言。': [
      '前の席にコメントを表示し、自分の YouTube チャンネルで投稿できます。',
      'See chat in the crowd and post from your YouTube channel.',
      '앞자리에서 채팅을 보고 내 YouTube 채널로 공개 메시지를 보내세요.',
    ],
    在觀眾席發言: ['客席からチャット', 'Chat from your seat', '관객석에서 채팅'],
    發言: ['チャット', 'Chat', '채팅'],
    返回應援: ['応援に戻る', 'Back to cheers', '응원으로 돌아가기'],
    顯示前排留言: ['前の席にコメントを表示', 'Show chat in the crowd', '앞자리 채팅 표시'],
    試看前排留言: ['客席コメントをプレビュー', 'Preview audience chat', '앞자리 채팅 미리보기'],
    僅在此裝置顯示: ['この端末のみ', 'Only on this device', '이 기기에서만 표시'],
    '這首好好聽！': ['この曲大好き！', 'Love this song!', '이 노래 너무 좋아요!'],
    '安可！': ['アンコール！', 'Encore!', '앵콜!'],
    アンコール: ['アンコール', 'アンコール', 'アンコール'],
    停止安可: ['終了', 'Stop encore', '앵콜 종료'],
    '片尾拍手、彩帶與暗場': ['終演前の拍手・銀テープ・暗転', 'Closing applause, streamers and fade-out', '엔딩 박수, 꽃가루와 암전'],
    尾曲安可: ['終演後のアンコール', 'Encore after the last song', '마지막 곡 후 앵콜'],
    '最後一首結束後，按拍手加入安可。關閉安可時，連播會回到第一首。': [
      '最後の曲が終わったら、拍手でアンコールに参加できます。オフにすると連続再生は先頭に戻ります。',
      'Tap Clap to join the encore. Turn this off to loop the playlist during continuous play.',
      '마지막 곡이 끝나면 박수를 눌러 앵콜에 참여하세요. 끄면 연속 재생 시 첫 곡으로 돌아가요.',
    ],
    觀眾: ['観客', 'Fan', '관객'],
    預覽: ['プレビュー', 'Preview', '미리보기'],
    'YouTube 直播': ['YouTube ライブ', 'YouTube Live', 'YouTube 라이브'],
    演出分類: ['公演の種類', 'Show categories', '공연 분류'],
    舞台影片: ['ステージ', 'Stage', '무대 영상'],
    橫式錄播: ['横配信', 'Landscape', '가로 다시보기'],
    直式錄播: ['縦配信', 'Portrait', '세로 다시보기'],
    其他: ['その他', 'Other', '기타'],
    我的歌單: ['マイリスト', 'My playlist', '내 재생목록'],
    分享: ['共有', 'Share', '공유'],
    新增歌曲: ['曲を追加', 'Add a song', '곡 추가'],
    用目前這首: ['今の曲を使う', 'Use current song', '현재 곡 사용'],
    內建場次: ['公演を選ぶ', 'Shows', '공연 선택'],
    片尾: ['動画の最後', 'Video end', '영상 끝'],
    只播選取的段落: ['選んだ曲だけ再生', 'Play only this chapter', '선택한 구간만 재생'],
    編輯歌曲: ['曲を編集', 'Edit song', '곡 편집'],
    加歌: ['曲を追加', 'Add song', '곡 추가'],
    編輯: ['編集', 'Edit', '편집'],
    返回歌單: ['リストに戻る', 'Back to playlist', '목록으로 돌아가기'],
    '曲名（選填）': ['曲名（任意）', 'Song title (optional)', '곡명 (선택)'],
    上一首: ['前の曲', 'Previous', '이전 곡'],
    下一首: ['次の曲', 'Next', '다음 곡'],
    複製歌單連結: ['リストのリンクをコピー', 'Copy playlist link', '재생목록 링크 복사'],
    已複製歌單連結: ['リストのリンクをコピーしました', 'Playlist link copied', '재생목록 링크를 복사했어요'],
    歌單連結: ['リストのリンク', 'Playlist link', '재생목록 링크'],
    '連播時按歌單順序播放。': [
      '連続再生ではリストの順に再生します。',
      'Continuous play follows the playlist order.',
      '연속 재생 시 목록 순서대로 재생해요.',
    ],
    '這支影片結束後，從歌單第一首開始連播。': [
      '動画が終わるとリストの先頭から連続再生します。',
      'When this video ends, continuous play starts at the top.',
      '현재 영상이 끝나면 목록 첫 곡부터 연속 재생해요.',
    ],
    管理歌曲: ['曲のメニュー', 'Song options', '곡 관리'],
    上移: ['上へ', 'Move up', '위로 이동'],
    下移: ['下へ', 'Move down', '아래로 이동'],
    從歌單移除: ['リストから外す', 'Remove from playlist', '목록에서 삭제'],
    '已移除歌曲，按此復原': [
      'リストから外しました。元に戻す',
      'Song removed. Undo',
      '곡을 삭제했어요. 실행 취소',
    ],
    加入歌單: ['リストに追加', 'Add to playlist', '목록에 추가'],
    舞台場景: ['ステージ', 'Stage setting', '무대 배경'],
    星夜舞台: ['星空ライブ', 'Starlight', '별빛 무대'],
    緋紅舞台: ['紅のライブ', 'Crimson', '붉은 무대'],
    藍紫歌回: ['青紫の歌枠', 'Blue studio', '청보라 무대'],
    玫瑰歌回: ['薔薇の歌枠', 'Rose studio', '로즈 무대'],
    冰藍夜景: ['氷の夜', 'Ice blue', '얼음빛 야경'],
    淡紫光廊: ['薄紫のホール', 'Lilac hall', '라일락 홀'],
    全場螢光棒: ['会場のペンライト', 'All penlights', '전체 응원봉'],
    自訂顏色: ['好きな色', 'Custom color', '색상 선택'],
    跟隨舞台: ['ステージ連動', 'Match stage', '무대에 맞춤'],
    約略時間: ['概算', 'Approx.', '예상 시간'],
    'YouTube 網址或嵌入碼': [
      'YouTube URL または埋め込みコード',
      'YouTube URL or embed code',
      'YouTube 주소 또는 삽입 코드',
    ],
    直播方向: ['動画の向き', 'Video orientation', '영상 방향'],
    加入並播放: ['追加して再生', 'Add and play', '추가 및 재생'],
    '加入的影片只留在這個分頁。': [
      '追加した動画はこのタブにのみ残ります。',
      'Added videos stay in this tab.',
      '추가한 영상은 이 탭에서만 유지됩니다.',
    ],
    橫式: ['横画面', 'Landscape', '가로'],
    直式: ['縦画面', 'Portrait', '세로'],
    '請使用有效的 YouTube 影片或直播網址。': [
      '有効な YouTube 動画または配信の URL を入力してください。',
      'Enter a valid YouTube video or live URL.',
      '올바른 YouTube 동영상 또는 방송 주소를 입력하세요.',
    ],
    '要登入 Google 嗎？': ['Google でログインしますか？', 'Sign in with Google?', 'Google로 로그인할까요?'],
    'Google 登入可用於 YouTube 直播留言，也可以直接用暱稱入場。': ['Google にログインすると YouTube のライブチャットに投稿できます。ニックネームだけでも入場できます。', 'Sign in to post in YouTube live chat, or enter with a nickname.', 'Google에 로그인하면 YouTube 라이브 채팅에 글을 쓸 수 있습니다. 닉네임만으로도 입장할 수 있습니다.'],
    '已授權，可以用暱稱入場。': ['認証済みです。ニックネームで入場できます。', 'Authorized. You can enter with your nickname.', '인증되었습니다. 닉네임으로 입장할 수 있습니다.'],
    'Google 登入未完成，可以重試或直接入場。': ['ログインを完了できませんでした。再試行するか、そのまま入場できます。', 'Sign-in did not finish. Try again or enter with your nickname.', '로그인이 완료되지 않았습니다. 다시 시도하거나 닉네임으로 입장할 수 있습니다.'],
    '使用 Google 登入': ['Google でログイン', 'Sign in with Google', 'Google로 로그인'],
    '登入即同意{0}與{1}。': [
      'ログインすると、{0}と{1}に同意したことになります。',
      'By signing in, you agree to our {0} and the {1}.',
      '로그인하면 {0} 및 {1}에 동의하게 됩니다.',
    ],
    隱私權政策: ['プライバシーポリシー', 'Privacy Policy', '개인정보처리방침'],
    'YouTube 服務條款': ['YouTube 利用規約', 'YouTube Terms of Service', 'YouTube 서비스 약관'],
    '已連結 Google 帳戶': ['Google アカウント連携済み', 'Google account connected', 'Google 계정 연결됨'],
    解除授權: ['連携を解除', 'Disconnect', '연결 해제'],
    重新確認直播: ['配信を再確認', 'Check stream again', '방송 다시 확인'],
    '傳送至 {0} 的聊天室': ['{0} のチャットに送信', 'Post to {0}’s chat', '{0} 채팅에 보내기'],
    輸入公開訊息: ['公開メッセージを入力', 'Write a public message', '공개 메시지 입력'],
    '前往 YouTube 使用會員表情': ['YouTube でメンバー限定絵文字を使う', 'Use members-only emoji on YouTube', 'YouTube에서 회원 전용 이모티콘 사용'],
    公開傳送: ['公開で送信', 'Send publicly', '공개 전송'],
    '前往 Google 管理授權': ['Google で権限を管理', 'Manage access on Google', 'Google에서 액세스 관리'],
    '無法連線至 YouTube，請重試。': [
      'YouTube に接続できません。もう一度お試しください。',
      'Could not connect to YouTube. Try again.',
      'YouTube에 연결할 수 없어요. 다시 시도하세요.',
    ],
    '載入 Google 登入…': ['ログインを読み込み中…', 'Loading Google sign-in…', 'Google 로그인 불러오는 중…'],
    '等待 Google 授權…': [
      'Google の許可を待っています…',
      'Waiting for Google approval…',
      'Google 승인 대기 중…',
    ],
    '確認直播中…': ['配信を確認中…', 'Checking the stream…', '방송 확인 중…'],
    '解除授權中…': ['連携を解除中…', 'Disconnecting…', '연결 해제 중…'],
    '已解除授權。': ['連携を解除しました。', 'Access revoked.', '연결이 해제됐어요.'],
    '已在此登出，請到 Google 確認是否已解除授權。': [
      'ログアウトしました。Google で権限の解除をご確認ください。',
      'Signed out here. Check your permissions on Google.',
      '이곳에서 로그아웃했어요. Google에서 권한 해제를 확인하세요.',
    ],
    '傳送中…': ['送信中…', 'Sending…', '보내는 중…'],
    '已送至 YouTube 聊天室。': [
      'YouTube チャットに送信しました。',
      'Sent to YouTube chat.',
      'YouTube 채팅에 보냈어요.',
    ],
    '無法載入 Google 登入，請重試。': [
      'Google ログインを読み込めません。再度お試しください。',
      'Google sign-in did not load. Try again.',
      'Google 로그인을 불러오지 못했어요. 다시 시도하세요.',
    ],
    '尚未授權 YouTube 發言，沒有送出訊息。': [
      'YouTube への投稿が許可されていません。送信していません。',
      'YouTube access was not granted. Nothing was sent.',
      'YouTube 채팅 권한이 없어 전송하지 않았어요.',
    ],
    '已取消登入。': ['ログインをキャンセルしました。', 'Sign-in cancelled.', '로그인이 취소됐어요.'],
    '請允許 Google 開啟登入視窗。': [
      'Google のログイン画面のポップアップを許可してください。',
      'Allow the Google sign-in popup.',
      'Google 로그인 팝업을 허용하세요.',
    ],
    '授權已過期，請重新登入。': [
      '権限が期限切れです。再度ログインしてください。',
      'Your session expired. Sign in again.',
      '인증이 만료됐어요. 다시 로그인하세요.',
    ],
    '直播已結束，無法再傳訊息。': [
      '配信が終了したため、送信できません。',
      'The stream has ended. Chat is closed.',
      '방송이 종료돼 메시지를 보낼 수 없어요.',
    ],
    '這場直播目前未開放聊天室。': [
      'この配信では現在チャットを利用できません。',
      'Chat is unavailable for this stream.',
      '현재 이 방송에서는 채팅을 이용할 수 없어요.',
    ],
    '無法確認是否送達，請先查看 YouTube 聊天室。': [
      '送信結果が不明です。まず YouTube チャットをご確認ください。',
      'Delivery is uncertain. Check YouTube chat before retrying.',
      '전송 여부를 확인할 수 없어요. 먼저 YouTube 채팅을 확인하세요.',
    ],
    '請先在 YouTube 建立頻道。': [
      '先に YouTube チャンネルを作成してください。',
      'Create a YouTube channel first.',
      '먼저 YouTube 채널을 만드세요.',
    ],
    '本站的 YouTube 配額已用完，請到 YouTube 發言。': [
      'このサイトの利用上限に達しました。YouTube で投稿してください。',
      'The site has reached its limit. Post on YouTube instead.',
      '사이트 할당량을 모두 사용했어요. YouTube에서 채팅하세요.',
    ],
    '傳送太頻繁，請稍後再試。': [
      '送信が多すぎます。少し待ってからお試しください。',
      'Too many messages. Wait a moment and try again.',
      '너무 자주 보냈어요. 잠시 후 다시 시도하세요.',
    ],
    '目前無法發言，請在 YouTube 確認頻道權限與聊天限制。': [
      'YouTube でチャンネルの権限とチャット制限をご確認ください。',
      'Check your channel permissions and chat restrictions on YouTube.',
      'YouTube에서 채널 권한과 채팅 제한을 확인하세요.',
    ],
    'YouTube 未接受訊息，請修改內容後再試。': [
      'YouTube に拒否されました。内容を修正して再度お試しください。',
      'YouTube rejected this message. Edit it and try again.',
      'YouTube에서 메시지를 거부했어요. 수정 후 다시 시도하세요.',
    ],
    '直播還沒開始。': [
      '配信はまだ始まっていません。',
      'The stream has not started yet.',
      '아직 방송이 시작되지 않았어요.',
    ],
    重試: ['再試行', 'Retry', '다시 시도'],
    設定: ['設定', 'Settings', '설정'],
    全螢幕: ['全画面', 'Full screen', '전체 화면'],
    退出全螢幕: ['全画面を終了', 'Exit full screen', '전체 화면 종료'],
    '此瀏覽器無法進入全螢幕。': [
      'このブラウザでは全画面にできません。',
      'Full screen is unavailable in this browser.',
      '이 브라우저에서는 전체 화면을 사용할 수 없어요.',
    ],
    開啟歌單: ['セットリストを開く', 'Open setlist', '세트리스트 열기'],
    應援動作: ['応援アクション', 'Cheers', '응원 동작'],
    隱藏介面: ['操作パネルを隠す', 'Hide controls', '메뉴 숨기기'],
    顯示介面: ['操作パネルを表示', 'Show controls', '메뉴 표시'],
    關閉: ['閉じる', 'Close', '닫기'],
    訪客: ['ゲスト', 'Guest', '게스트'],
    '在 YouTube 觀看官方演出': [
      'YouTube で公式動画を観る',
      'Watch the official video on YouTube',
      'YouTube에서 공식 영상 보기',
    ],
    '播放受限，請點左下角的 YouTube 連結。': [
      '再生が制限されています。左下の YouTube リンクからご覧ください。',
      'Playback is restricted. Use the YouTube link at the bottom left.',
      '재생이 제한됐어요. 왼쪽 아래의 YouTube 링크를 눌러 주세요.',
    ],
    '全場含虛擬觀眾，{0} 位已登入': [
      'バーチャル観客を含む人数。入場者は{0}人',
      'Includes virtual fans. Joined guests: {0}',
      '가상 관객 포함, 입장한 관객 {0}명',
    ],
    登入入場: ['入場', 'Join', '입장'],
    我的座位: ['自分の席', 'My seat', '내 자리'],
    以暱稱登入: ['ニックネームで入場', 'Join with a nickname', '닉네임으로 입장'],
    '正在連線至觀眾席…': ['会場に接続中…', 'Connecting to the venue…', '공연장에 연결 중…'],
    '座位已滿，仍可在此觀看。': [
      '満席ですが、そのまま視聴できます。',
      'All seats are taken. You can still watch.',
      '만석이지만 계속 시청할 수 있어요.',
    ],
    '請輸入 1 至 16 個字的暱稱，避免使用特殊符號。': [
      '特殊記号を避け、1〜16文字で入力してください。',
      'Enter 1–16 characters. Avoid special symbols.',
      '특수 기호를 제외하고 1~16자로 입력하세요.',
    ],
    已更新座位: ['座席情報を更新しました', 'Seat updated', '좌석 정보가 변경됐어요'],
    '{0}，歡迎入場': ['{0}さん、ようこそ！', 'Welcome, {0}!', '{0}님, 환영해요!'],
    '已入場 {0} 人 · 虛擬觀眾 {1} 人': [
      '入場者 {0}人 · バーチャル観客 {1}人',
      'Guests {0} · Virtual fans {1}',
      '입장 {0}명 · 가상 관객 {1}명',
    ],
    '（你）': ['（あなた）', ' (you)', ' (나)'],
    觀眾暱稱: ['ニックネーム', 'Nickname', '닉네임'],
    輸入暱稱: ['ニックネームを入力', 'Enter a nickname', '닉네임 입력'],
    螢光棒顏色: ['ペンライトの色', 'Light stick color', '응원봉 색상'],
    '座區 {0}': ['ブロック {0}', 'Section {0}', '{0} 구역'],
    單人模式: ['ソロモード', 'Solo mode', '싱글 모드'],
    只在本機入座: ['この端末だけで参加', 'Take a private seat', '이 기기에서만 참여'],
    '單人模式，暱稱和應援只在此分頁顯示。': [
      'ソロモードです。ニックネームと応援はこのタブだけに表示されます。',
      'Solo mode. Your name and cheers appear only in this tab.',
      '싱글 모드입니다. 닉네임과 응원은 이 탭에만 표시됩니다.',
    ],
    '同一場館的觀眾可以看見你的暱稱與應援動作。影片由每個人自行播放。': [
      '会場のほかの人にニックネームと応援が表示されます。動画の再生は各自で操作します。',
      'Others here can see your nickname and cheers. Each viewer controls their own video.',
      '다른 관객에게 닉네임과 응원 동작이 보여요. 영상은 각자 재생해요.',
    ],
    儲存變更: ['変更を保存', 'Save changes', '변경 사항 저장'],
    加入觀眾席: ['席に着く', 'Take a seat', '착석하기'],
    '請先輸入暱稱。': ['ニックネームを入力してください。', 'Enter a nickname first.', '닉네임을 입력하세요.'],
    登出座位: ['席を離れる', 'Leave seat', '자리 떠나기'],
    '已登出，可以繼續觀賞演出。': [
      '席を離れました。引き続き視聴できます。',
      'You left your seat. You can keep watching.',
      '자리를 떠났어요. 계속 시청할 수 있어요.',
    ],
    藍紫: ['青紫', 'Blue violet', '청보라'],
    冰藍: ['アイスブルー', 'Ice blue', '아이스 블루'],
    月白: ['ムーンホワイト', 'Moon white', '문 화이트'],
    紫羅蘭: ['バイオレット', 'Violet', '바이올렛'],
    櫻花粉: ['桜色', 'Cherry pink', '벚꽃 핑크'],
    薄荷綠: ['ミントグリーン', 'Mint green', '민트 그린'],
    琥珀黃: ['アンバー', 'Amber', '앰버'],
    揮螢光棒: ['ペンライト', 'Wave', '응원봉'],
    換色: ['色替え', 'Color', '색상'],
    愛心: ['ハート', 'Heart', '하트'],
    拍手: ['拍手', 'Clap', '박수'],
    星光: ['星', 'Star', '별빛'],
    觀眾席: ['客席', 'Audience', '관객석'],
    演出歌單: ['セットリスト', 'Setlist', '세트리스트'],
    切換視角: ['視点を切り替える', 'Camera views', '시점 변경'],
    場館設定: ['会場設定', 'Venue settings', '공연장 설정'],
    語言: ['言語', 'Language', '언어'],
    '請啟用 WebGL 2 以使用 3D 舞台。': [
      '3Dステージには WebGL 2 が必要です。',
      'Enable WebGL 2 for the 3D stage.',
      '3D 무대를 보려면 WebGL 2를 켜세요.',
    ],
    '無法啟動 WebGL，已切換為一般播放。': [
      'WebGL を起動できないため、通常再生に切り替えました。',
      'WebGL is unavailable. Switched to standard playback.',
      'WebGL을 시작할 수 없어 일반 재생으로 전환했어요.',
    ],
    環境光跟隨影片: ['映像に照明を合わせる', 'Match lights to video', '영상에 맞춰 조명 변경'],
    場館色調: ['会場の照明色', 'Venue color', '공연장 조명 색상'],
    自動: ['自動', 'Auto', '자동'],
    粉紅: ['ピンク', 'Pink', '분홍'],
    紅: ['赤', 'Red', '빨강'],
    暖金: ['ゴールド', 'Warm gold', '웜 골드'],
    白光: ['白', 'White', '백색광'],
    同步燈色: ['照明付き', 'Lights', '조명 포함'],
    保留儲存的燈色: ['保存済みの照明を使う', 'Keep saved lighting', '저장한 조명 유지'],
    記下本場燈色: ['この動画の照明を記録', 'Remember lighting for this video', '이 영상의 조명 기록'],
    '只記下播放時的場館色號和時間。存到歌單後，分享連結可讓手機跟著換燈。': [
      '再生中の会場の配色番号と時刻だけを記録します。リストに保存してリンクを共有するとスマホでも再現できます。',
      'Save venue color presets and times during playback. Add them to your playlist and share its link to use the lighting on a phone.',
      '재생 중 공연장 조명 색상 번호와 시간만 기록합니다. 재생목록에 저장한 링크를 공유하면 휴대폰에서도 조명이 바뀝니다.',
    ],
    存到我的歌單: ['リストに保存', 'Save to playlist', '재생목록에 저장'],
    清除暫存: ['下書きを消す', 'Clear draft', '임시 기록 지우기'],
    '已記下 {0} 的燈色': ['記録した照明 {0}', 'Lighting saved for {0}', '조명 {0} 기록'],
    '播放影片後開始記下燈色。': [
      '再生すると記録が始まります。',
      'Play the video to start collecting colors.',
      '재생하면 색상 기록이 시작됩니다.',
    ],
    '分段過多，請清除暫存後重試。': [
      '区間が多すぎます。下書きを消してやり直してください。',
      'Too many separate clips. Clear the draft and try again.',
      '구간이 너무 많습니다. 임시 기록을 지우고 다시 시도하세요.',
    ],
    '已存入「其他」。點歌名開啟歌單，即可分享。': [
      '「その他」に保存しました。曲名からリストを開いて共有できます。',
      'Saved to Other. Tap the song title to open and share the playlist.',
      '기타에 저장했습니다. 곡명을 눌러 재생목록을 열고 공유하세요.',
    ],
    '自動套用歌單燈色。沒有記錄的片段沿用場館配色。': [
      '保存済みの照明を使用中。記録のない区間は通常の会場の色に戻ります。',
      'Using playlist lighting. Other sections use the normal venue colors.',
      '재생목록 조명 사용 중입니다. 기록이 없는 구간은 기본 공연장 조명을 사용합니다.',
    ],
    同步分頁燈色: ['タブの色に同期', 'Sync lights to this tab', '이 탭과 조명 동기화'],
    停止同步燈色: ['色の同期を停止', 'Stop syncing lights', '조명 동기화 중지'],
    '分享目前分頁，讓燈光跟隨畫面。只在本機判色，不錄影、不上傳。': [
      '現在のタブを共有すると照明が映像の色に合わせて変わります。端末内で処理し、録画や送信はしません。',
      'Share this tab to match the lights to the picture. Colors are analyzed on this device. Nothing is recorded or uploaded.',
      '현재 탭을 공유하면 화면 색에 따라 조명이 바뀝니다. 기기에서만 분석하며 녹화하거나 업로드하지 않습니다.',
    ],
    '此瀏覽器不支援分頁取色。使用場館配色與節奏。': [
      'このブラウザではタブの色を取得できないため、会場の配色とリズムを使います。',
      'This browser can’t read tab colors. Lights follow the stage palette and beat.',
      '이 브라우저는 탭 색상 감지를 지원하지 않아 공연장 색상과 박자를 사용합니다.',
    ],
    '未取得畫面。請選擇目前的 LumiLive 分頁。': [
      '現在開いている LumiLive タブを選んでください。',
      'No picture received. Choose this LumiLive tab.',
      '화면을 받지 못했습니다. 현재 LumiLive 탭을 선택하세요.',
    ],
    '正在本機同步舞台顏色。停止分享即可恢復場館配色。': [
      'この端末で照明を同期中です。共有を停止すると会場の配色に戻ります。',
      'Syncing lights on this device. Stop sharing to restore the stage palette.',
      '기기에서 조명을 동기화하고 있습니다. 공유를 중지하면 원래 색상으로 돌아갑니다.',
    ],
    舞台光束: ['ステージライト', 'Stage beams', '무대 조명'],
    舞台特效: ['ステージ演出', 'Stage effects', '무대 연출'],
    光束掃向觀眾: ['客席へのムービング', 'Beams over the crowd', '객석으로 향하는 조명'],
    '舞台前方的燈會轉向觀眾席，只照在影片外圍，不會蓋住影片。': [
      'ステージ前方のライトが客席へ振られます。照らすのは映像の外側だけで、映像には重なりません。',
      'Lights at the front of the stage swing toward the seats. They stay around the video and never cover it.',
      '무대 앞쪽 조명이 객석으로 움직여요. 영상 바깥만 비추고 영상을 가리지 않아요.',
    ],
    'CO2 與低霧': ['CO2・スモーク', 'CO2 and low fog', 'CO2와 낮은 안개'],
    '快歌在熱度條滿格與燈光突然變亮時噴 CO2，抒情歌鋪低霧，MC 時不放。開麥克風跟拍時，安靜後的重拍也會觸發。':
      [
        'アップテンポ曲では、熱気ゲージが満タンになった時と照明が急に明るくなった時にCO2を噴射し、バラードではスモークを低く流します。MC中は使いません。マイクで拍を取っていると、静かなパートの後の強い拍でも噴射します。',
        'CO2 fires in fast songs when the heat bar fills or the lights suddenly brighten, low fog rolls in for ballads, and neither runs during MC. With the microphone on, a strong beat after a quiet passage fires it too.',
        '빠른 곡에서 열기 게이지가 가득 차거나 조명이 갑자기 밝아지면 CO2를 뿜고, 발라드에는 낮은 안개를 깔아요. MC 중에는 쓰지 않아요. 마이크로 박자를 잡으면 조용한 구간 뒤의 강한 박자에도 반응해요.',
      ],
    全開: ['フル', 'Full', '최대'],
    柔和: ['控えめ', 'Gentle', '은은하게'],
    停用: ['オフ', 'Off', '끄기'],
    演唱會: ['ライブ', 'Concert', '콘서트'],
    熱力全開: ['アップテンポ', 'High energy', '신나는 곡'],
    抒情: ['バラード', 'Ballad', '발라드'],
    談話: ['トーク', 'Talk', '토크'],
    歌回: ['歌枠', 'Karaoke stream', '노래 방송'],
    '每首歌自動判斷，目前為「{0}」。': [
      '曲ごとに自動で切り替えます。現在は「{0}」です。',
      'Matches each song automatically. Now: {0}.',
      '곡마다 자동으로 맞춰요. 지금은 {0} 모드예요.',
    ],
    '依實測速度判斷，目前為「{0}」。': [
      '測ったテンポに合わせています。現在は「{0}」です。',
      'Following the tempo you measured. Now: {0}.',
      '측정한 박자에 맞추고 있어요. 지금은 {0} 모드예요.',
    ],
    '每首歌都有火花、彩帶與雷射。': [
      'どの曲でも火花、テープ、レーザーを使います。',
      'Sparks, streamers and lasers for every song.',
      '모든 곡에 불꽃, 테이프, 레이저를 사용해요.',
    ],
    '只保留煙霧、彩帶與柔和燈光。': [
      'スモーク、テープ、やわらかな光だけを残します。',
      'Only haze, streamers and soft light.',
      '연기, 테이프, 부드러운 빛만 남겨요.',
    ],
    '關閉火花、彩帶、雷射與閃光，只保留煙霧。': [
      '火花、テープ、レーザー、フラッシュを止め、スモークだけを残します。',
      'No sparks, streamers, lasers or flashes. Haze only.',
      '불꽃, 테이프, 레이저, 플래시 없이 연기만 남겨요.',
    ],
    '全場一起應援會累積熱度，滿格時會噴出彩帶與火花。': [
      'みんなで応援すると熱気がたまり、満タンになるとテープと火花が飛び出します。',
      'Cheering together fills the heat bar. When it is full, streamers and sparks go off.',
      '함께 응원하면 열기가 쌓이고, 가득 차면 테이프와 불꽃이 터져요.',
    ],
    '全場熱度爆表！': ['会場の熱気が最高潮！', 'The crowd is on fire!', '공연장 열기가 최고조!'],
    舞台視差: ['ステージの視差効果', 'Stage parallax', '무대 시차 효과'],
    沉靜模式: ['静かなモード', 'Quiet mode', '차분한 모드'],
    '柔和燈光，觀眾慢搖。播放時介面會淡出，輕觸觀眾席或移動滑鼠即可顯示。': [
      '照明を抑え、ペンライトがゆっくり揺れます。再生中に消えた操作ボタンは、客席のタップかマウスの移動で再表示できます。',
      'Softer lights and slower waves. Controls fade during playback. Tap the crowd or move your mouse to show them.',
      '부드러운 조명 아래 응원봉이 천천히 움직여요. 재생 중 사라진 버튼은 관객석을 탭하거나 마우스를 움직이면 다시 보여요.',
    ],
    減少動態效果: ['動きを減らす', 'Reduce motion', '동작 줄이기'],
    '長按揮棒或拍手可以連續應援。': [
      'ペンライトや拍手は長押しで続けられます。',
      'Hold Wave or Clap to keep cheering.',
      '응원봉이나 박수 버튼을 길게 누르면 계속 응원해요.',
    ],
    歌單: ['セトリ', 'Setlist', '세트리스트'],
    一般: ['一般', 'General', '일반'],
    燈光與特效: ['照明と演出', 'Lights and effects', '조명과 효과'],
    應援節拍: ['応援のリズム', 'Cheer rhythm', '응원 박자'],
    顯示與舒適: ['表示と快適さ', 'Display and comfort', '화면과 편안함'],
    留言: ['コメント', 'Comments', '댓글'],
    快速上手: ['はじめかた', 'Getting started', '시작하기'],
    應援: ['応援', 'Cheer', '응원'],
    播放或暫停: ['再生・一時停止', 'Play or pause', '재생 또는 일시 정지'],
    '倒退或快轉 10 秒': ['10 秒戻る・進む', 'Back or forward 10 seconds', '10초 뒤로 또는 앞으로'],
    關閉選單: ['メニューを閉じる', 'Close the menu', '메뉴 닫기'],
    重看新手導覽: ['ガイドをもう一度見る', 'Show the tips again', '도움말 다시 보기'],
    '按 ▶ 開始演出，點「歌單」可以換歌。': [
      '▶ で開演。「セトリ」から曲を選べます。',
      'Press ▶ to start the show. Open the setlist to pick a song.',
      '▶를 눌러 공연을 시작하세요. 세트리스트에서 곡을 고를 수 있어요.',
    ],
    '跟著節拍應援，集滿熱度就能點亮舞台。': [
      'リズムに合わせて応援し、熱気ゲージを満タンにするとステージが輝きます。',
      'Cheer to the beat and fill the heat bar to light up the stage.',
      '박자에 맞춰 응원해 열기 게이지를 채우면 무대가 빛나요.',
    ],
    '點相機換視角，點聲波圖示讓螢光棒跟著節拍。': [
      'カメラで視点を変更、波形アイコンでペンライトを拍に合わせます。',
      'Tap the camera to change your view, or the sound wave to sync the penlights to the beat.',
      '카메라로 시점을 바꾸고, 파형 아이콘으로 응원봉을 박자에 맞춰요.',
    ],
    'LumiLive 是虛擬演唱會場館。影音由 {0} 提供。': [
      'LumiLive はバーチャルライブ会場です。映像と音声の提供元は{0}です。',
      'LumiLive is a virtual concert venue. Video and audio come from {0}.',
      'LumiLive는 가상 콘서트장입니다. 영상과 음원 출처는 {0}입니다.',
    ],
    點歌歌回: ['リクエスト歌枠', 'Karaoke', '신청곡 방송'],
    直式歌回: ['縦型歌枠', 'Vertical stream', '세로 라이브'],
    '歌回近景 · 5:58': ['歌枠アップ · 5:58', 'Close-up · 5:58', '노래 방송 클로즈업 · 5:58'],
    '全身舞台 · LIVE ver.': ['全身ステージ · LIVE ver.', 'Full stage · LIVE ver.', '전신 무대 · LIVE ver.'],
    視線高度: ['目線の高さ', 'Eye level', '시선 높이'],
    前排中央: ['最前中央', 'Front center', '앞줄 중앙'],
    中段走道: ['中央通路', 'Mid aisle', '중간 통로'],
    後排全景: ['後方全景', 'Rear wide', '뒷줄 전경'],
    已鎖定座位視角: ['座席視点を固定中', 'Seat view locked', '좌석 시점 고정됨'],
    第一人稱: ['一人称', 'First person', '1인칭'],
    全場: ['全景', 'Wide view', '전체 보기'],
    最前排: ['最前列', 'Front row', '맨 앞줄'],
    左側席: ['左側席', 'Left side', '왼쪽 좌석'],
    右側席: ['右側席', 'Right side', '오른쪽 좌석'],
    二樓看台: ['2階席', 'Balcony', '2층 객석'],
    從自己的座位看向舞台: ['自分の席からステージを眺める', 'Watch from your seat', '내 자리에서 무대 보기'],
    正中央看全場應援: [
      '中央から会場全体を見渡す',
      'See the crowd from the center',
      '중앙에서 관객석 전체 보기',
    ],
    靠近舞台看舞步: ['間近でダンスを楽しむ', 'See the dancing up close', '가까이서 춤 보기'],
    從左側看向主舞台: ['左側からステージを見る', 'See the stage from the left', '왼쪽에서 무대 보기'],
    從右側看向主舞台: ['右側からステージを見る', 'See the stage from the right', '오른쪽에서 무대 보기'],
    俯瞰整片螢光海: ['ペンライトの海を見下ろす', 'Look down on a sea of lights', '응원봉 물결 내려다보기'],
    '拖曳舞台兩側或螢光海，就能左右探身。': [
      'ステージの両脇や客席をドラッグすると左右に体を傾けられます。',
      'Drag beside the stage or across the crowd to lean left or right.',
      '무대 양옆이나 관객석을 드래그해 좌우로 움직여 보세요.',
    ],
  }),
)

export function t(source: string, ...values: (string | number)[]) {
  const row = translations.get(source)
  const text = current === 'zh-Hant' || !row ? source : row[{ ja: 0, en: 1, ko: 2 }[current]]
  return text.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)]))
}
