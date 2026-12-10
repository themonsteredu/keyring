export const feelings = {
  happy:   { label: '행복', phrase: '오늘 기분이 좋아!' },
  excited: { label: '신남', phrase: '우와, 신난다!' },
  sleepy:  { label: '졸림', phrase: '하암, 졸려.' },
  sad:     { label: '슬픔', phrase: '조금 속상해. 안아 줄래?' },
  angry:   { label: '화남', phrase: '나 지금 조금 화났어.' },
  love:    { label: '사랑', phrase: '네가 정말 좋아!' }
};
export const greeting = '만나서 반가워!';
export const clipNames = new Map(Object.entries(feelings).map(([name, mood]) => [mood.phrase, name]));
clipNames.set(greeting, 'hello');
