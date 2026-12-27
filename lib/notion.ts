import { APIErrorCode, Client, isNotionClientError } from '@notionhq/client';
import type { PageObjectResponse } from '@notionhq/client/build/src/api-endpoints';

const notion = new Client({
  auth: process.env.NOTION_TOKEN,
});

export interface Project {
  id: string;
  title: string;
  description: string;
  role: string;
  technologies: string[];
  imageUrl?: string;
  startDate: string;
  endDate?: string;
}

interface PageImage {
  url: string;
  // 노션에 업로드한 파일의 URL은 약 1시간 후 만료됨
  expires: boolean;
}

// 커버 이미지 우선, 없으면 Image 속성 사용
function getPageImage(page: PageObjectResponse): PageImage | undefined {
  if (page.cover?.type === 'external') {
    return { url: page.cover.external.url, expires: false };
  }
  if (page.cover?.type === 'file') {
    return { url: page.cover.file.url, expires: true };
  }

  const imageProperty = page.properties.Image;
  if (imageProperty?.type === 'files') {
    const firstFile = imageProperty.files[0];
    if (firstFile?.type === 'file') {
      return { url: firstFile.file.url, expires: true };
    }
    if (firstFile?.type === 'external') {
      return { url: firstFile.external.url, expires: false };
    }
  }

  return undefined;
}

// 만료되는 URL이 캐시된 페이지에 남지 않도록 고정 API 경로로 대체
function getStableImageUrl(page: PageObjectResponse): string | undefined {
  const image = getPageImage(page);
  return image?.expires ? `/api/project-image/${page.id}` : image?.url;
}

// 노션에 업로드된 프로젝트 이미지의 새 임시 URL을 조회 (없으면 null)
export async function getFreshImageUrl(id: string): Promise<string | null> {
  try {
    const page = await notion.pages.retrieve({ page_id: id });
    if (!('parent' in page) || page.parent.type !== 'database_id') {
      return null;
    }

    // 포트폴리오 데이터베이스에 속한 페이지만 허용
    const normalize = (value?: string) => value?.replace(/-/g, '').toLowerCase();
    if (normalize(page.parent.database_id) !== normalize(process.env.NOTION_DATABASE_ID)) {
      return null;
    }

    const image = getPageImage(page as PageObjectResponse);
    return image?.expires ? image.url : null;
  } catch (error) {
    if (isNotionClientError(error) && error.code === APIErrorCode.ObjectNotFound) {
      return null;
    }
    throw error;
  }
}

export async function getProjects(): Promise<Project[]> {
  const databaseId = process.env.NOTION_DATABASE_ID;
  
  if (!databaseId) {
    throw new Error('Missing NOTION_DATABASE_ID environment variable');
  }

  try {
    const response = await notion.databases.query({
      database_id: databaseId,
      sorts: [
        {
          property: 'Date',
          direction: 'ascending',
        },
      ],
    });

    const projects: Project[] = response.results.map((page) => {
      const fullPage = page as PageObjectResponse;
      const properties = fullPage.properties;
      
      const imageUrl = getStableImageUrl(fullPage);

      const nameProperty = properties.Name;
      const descriptionProperty = properties.Description;
      const roleProperty = properties.Role;
      const technologiesProperty = properties.Technologies;
      const dateProperty = properties.Date;
      
      return {
        id: fullPage.id,
        title: nameProperty?.type === 'title' ? nameProperty.title[0]?.plain_text || '' : '',
        description: descriptionProperty?.type === 'rich_text' ? descriptionProperty.rich_text[0]?.plain_text || '' : '',
        role: roleProperty?.type === 'rich_text' ? roleProperty.rich_text[0]?.plain_text || '' : '',
        technologies: technologiesProperty?.type === 'multi_select' 
          ? technologiesProperty.multi_select.map((tech: { name: string }) => tech.name) 
          : [],
        imageUrl: imageUrl,
        startDate: dateProperty?.type === 'date' ? dateProperty.date?.start || new Date().toISOString() : new Date().toISOString(),
        endDate: dateProperty?.type === 'date' ? dateProperty.date?.end || undefined : undefined,
      };
    });

    return projects;
  } catch (error) {
    console.error('Error fetching projects from Notion:', error);
    throw error;
  }
}

export async function getProjectById(id: string): Promise<Project | null> {
  try {
    const page = await notion.pages.retrieve({ page_id: id });
    const fullPage = page as PageObjectResponse;
    const properties = fullPage.properties;
    
    const imageUrl = getStableImageUrl(fullPage);

    const nameProperty = properties.Name;
    const descriptionProperty = properties.Description;
    const roleProperty = properties.Role;
    const technologiesProperty = properties.Technologies;
    const dateProperty = properties.Date;
    
    return {
      id: fullPage.id,
      title: nameProperty?.type === 'title' ? nameProperty.title[0]?.plain_text || '' : '',
      description: descriptionProperty?.type === 'rich_text' ? descriptionProperty.rich_text[0]?.plain_text || '' : '',
      role: roleProperty?.type === 'rich_text' ? roleProperty.rich_text[0]?.plain_text || '' : '',
      technologies: technologiesProperty?.type === 'multi_select' 
        ? technologiesProperty.multi_select.map((tech: { name: string }) => tech.name) 
        : [],
      imageUrl: imageUrl,
      startDate: dateProperty?.type === 'date' ? dateProperty.date?.start || new Date().toISOString() : new Date().toISOString(),
      endDate: dateProperty?.type === 'date' ? dateProperty.date?.end || undefined : undefined,
    };
  } catch (error) {
    console.error('Error fetching project from Notion:', error);
    throw error;
  }
}