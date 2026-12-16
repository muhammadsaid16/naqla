import type {Page} from '@playwright/test';
export async function learningSection(page:Page,name:string){await page.getByRole('navigation',{name:'أقسام التعلم',exact:true}).getByRole('button',{name,exact:true}).click();}
export async function coachSection(page:Page,name:string){await page.getByRole('navigation',{name:'أقسام مدربي',exact:true}).getByRole('button',{name,exact:true}).click();}
export async function progressSection(page:Page,name:string){await page.getByRole('navigation',{name:'أقسام التقدم',exact:true}).getByRole('button',{name,exact:true}).click();}
export async function taskDetails(page:Page){const nav=page.getByRole('navigation',{name:'عرض مساحة التدريب',exact:true});if(await nav.isVisible())await nav.getByRole('button').nth(1).click();}
export async function taskBoard(page:Page){const nav=page.getByRole('navigation',{name:'عرض مساحة التدريب',exact:true});if(await nav.isVisible())await nav.getByRole('button',{name:'الرقعة',exact:true}).click();}
