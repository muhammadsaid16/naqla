export async function learningSection(page,name){await page.getByRole('navigation',{name:'أقسام التعلم',exact:true}).getByRole('button',{name,exact:true}).click();}
export async function coachSection(page,name){await page.getByRole('navigation',{name:'أقسام مدربي',exact:true}).getByRole('button',{name,exact:true}).click();}
export async function progressSection(page,name){await page.getByRole('navigation',{name:'أقسام التقدم',exact:true}).getByRole('button',{name,exact:true}).click();}
export async function taskDetails(page){const nav=page.getByRole('navigation',{name:'عرض مساحة التدريب',exact:true});if(await nav.isVisible())await nav.getByRole('button').nth(1).click();}
export async function taskBoard(page){const nav=page.getByRole('navigation',{name:'عرض مساحة التدريب',exact:true});if(await nav.isVisible())await nav.getByRole('button',{name:'الرقعة',exact:true}).click();}
export async function playBoard(page){await page.getByRole('navigation',{name:'لوحة المباراة',exact:true}).getByRole('button',{name:'الرقعة',exact:true}).click();}
export async function playCoach(page){await page.getByRole('button',{name:'تعليقات مدربي',exact:true}).click();}
export async function playReview(page){await page.getByRole('button',{name:'تحليل نقلتي',exact:true}).click();}
