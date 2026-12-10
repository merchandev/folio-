declare module 'page-flip' {
  export class PageFlip {
    constructor(element: HTMLElement, settings: Record<string, number | string | boolean>);
    loadFromHTML(elements: HTMLElement[]): void;
    on(event: string, callback: (event: {data: unknown; object: PageFlip}) => void): void;
    flipNext(corner?: string): void;
    flipPrev(corner?: string): void;
    flip(page: number, corner?: string): void;
    turnToPage(page: number): void;
    turnToNextPage(): void;
    turnToPrevPage(): void;
    getCurrentPageIndex(): number;
    getOrientation(): 'portrait' | 'landscape';
    getState(): string;
    getBoundsRect(): {left:number;top:number;width:number;height:number;pageWidth:number};
    getRender(): {finishAnimation():void};
    getFlipController(): {start(point:{x:number;y:number}):boolean;fold(point:{x:number;y:number}):void;getCalculation():{getPosition():{x:number;y:number};getCorner():'top'|'bottom'}|null};
    destroy(): void;
  }
}
